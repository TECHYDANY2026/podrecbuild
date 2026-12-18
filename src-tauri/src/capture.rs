//! Native screen / window capture (desktop only). Frames go to the UI as JPEG/PNG bytes, so the
//! system "choose what to share" picker never appears.
use serde::Serialize;
use std::io::Cursor;
use image::{codecs::jpeg::JpegEncoder, DynamicImage, ImageFormat, Rgba, RgbaImage};
use xcap::{Monitor, Window};

#[derive(Serialize)]
pub struct SourceInfo {
    kind: String, // "monitor" | "window"
    id: u32,
    name: String,
    app: String,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    primary: bool,
}

fn es<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

fn list_blocking() -> Result<Vec<SourceInfo>, String> {
    let mut out = Vec::new();
    for m in Monitor::all().map_err(es)? {
        out.push(SourceInfo {
            kind: "monitor".into(),
            id: m.id().map_err(es)?,
            name: m.name().unwrap_or_default(),
            app: String::new(),
            x: m.x().unwrap_or(0),
            y: m.y().unwrap_or(0),
            w: m.width().unwrap_or(0),
            h: m.height().unwrap_or(0),
            primary: m.is_primary().unwrap_or(false),
        });
    }
    // Windows may be unavailable (e.g. pure Wayland) - the monitors above still work.
    if let Ok(wins) = Window::all() {
        for w in wins {
            let title = w.title().unwrap_or_default();
            let app = w.app_name().unwrap_or_default();
            let (ww, wh) = (w.width().unwrap_or(0), w.height().unwrap_or(0));
            if title.trim().is_empty()
                || ww < 80
                || wh < 60
                || w.is_minimized().unwrap_or(false)
                || app.to_lowercase().contains("podrec")
                || title.to_lowercase().starts_with("podrec")
            {
                continue;
            }
            out.push(SourceInfo {
                kind: "window".into(),
                id: w.id().map_err(es)?,
                name: title,
                app,
                x: w.x().unwrap_or(0),
                y: w.y().unwrap_or(0),
                w: ww,
                h: wh,
                primary: false,
            });
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn list_sources() -> Result<Vec<SourceInfo>, String> {
    tauri::async_runtime::spawn_blocking(list_blocking)
        .await
        .map_err(es)?
}

// ---- tiny arrow cursor, because screen grabs do not include the mouse pointer ----
fn seg_dist(p: (f32, f32), a: (f32, f32), b: (f32, f32)) -> f32 {
    let (dx, dy) = (b.0 - a.0, b.1 - a.1);
    let len2 = dx * dx + dy * dy;
    let t = if len2 == 0.0 { 0.0 } else { (((p.0 - a.0) * dx + (p.1 - a.1) * dy) / len2).clamp(0.0, 1.0) };
    let (cx, cy) = (a.0 + t * dx, a.1 + t * dy);
    ((p.0 - cx).powi(2) + (p.1 - cy).powi(2)).sqrt()
}

fn inside(poly: &[(f32, f32)], p: (f32, f32)) -> bool {
    let mut c = false;
    let mut j = poly.len() - 1;
    for i in 0..poly.len() {
        let (a, b) = (poly[i], poly[j]);
        if (a.1 > p.1) != (b.1 > p.1) && p.0 < (b.0 - a.0) * (p.1 - a.1) / (b.1 - a.1) + a.0 {
            c = !c;
        }
        j = i;
    }
    c
}

fn draw_cursor(img: &mut RgbaImage, cx: i32, cy: i32, scale: f32) {
    let k = scale.max(1.0) * 1.15;
    let shape: [(f32, f32); 7] = [(0., 0.), (0., 17.), (4.2, 13.2), (7., 19.5), (9.8, 18.3), (7.2, 12.2), (12., 12.)];
    let pts: Vec<(f32, f32)> = shape.iter().map(|(x, y)| (cx as f32 + x * k, cy as f32 + y * k)).collect();
    let (w, h) = (img.width() as i32, img.height() as i32);
    let pad = (2.0 * k) as i32 + 1;
    let (x0, x1) = ((cx - pad).max(0), (cx + (13.0 * k) as i32 + pad).min(w - 1));
    let (y0, y1) = ((cy - pad).max(0), (cy + (20.0 * k) as i32 + pad).min(h - 1));
    for y in y0..=y1 {
        for x in x0..=x1 {
            let p = (x as f32 + 0.5, y as f32 + 0.5);
            if inside(&pts, p) {
                img.put_pixel(x as u32, y as u32, Rgba([255, 255, 255, 255]));
            } else {
                let mut d = f32::MAX;
                for i in 0..pts.len() {
                    d = d.min(seg_dist(p, pts[i], pts[(i + 1) % pts.len()]));
                }
                if d < 1.4 * k {
                    img.put_pixel(x as u32, y as u32, Rgba([0, 0, 0, 255]));
                }
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn capture_blocking(
    kind: String,
    id: u32,
    crop: Option<[f64; 4]>,
    format: String,
    quality: u8,
    max_w: Option<u32>,
    cursor: Option<(f64, f64)>,
) -> Result<Vec<u8>, String> {
    // 1. grab
    let (mut img, ox, oy, scale): (RgbaImage, i32, i32, f32) = if kind == "window" {
        let w = Window::all()
            .map_err(es)?
            .into_iter()
            .find(|w| w.id().ok() == Some(id))
            .ok_or("That window is gone.")?;
        (w.capture_image().map_err(es)?, w.x().unwrap_or(0), w.y().unwrap_or(0), 1.0)
    } else {
        let mons = Monitor::all().map_err(es)?;
        let m = mons
            .iter()
            .find(|m| m.id().ok() == Some(id))
            .or_else(|| mons.iter().find(|m| m.is_primary().unwrap_or(false)))
            .or_else(|| mons.first())
            .ok_or("No screen found.")?;
        (m.capture_image().map_err(es)?, m.x().unwrap_or(0), m.y().unwrap_or(0), m.scale_factor().unwrap_or(1.0))
    };

    // 2. crop (fractions of the full frame)
    let (mut crop_x, mut crop_y) = (0i32, 0i32);
    if let Some([fx, fy, fw, fh]) = crop {
        let (iw, ih) = (img.width() as f64, img.height() as f64);
        let x = (fx.clamp(0.0, 1.0) * iw).round() as u32;
        let y = (fy.clamp(0.0, 1.0) * ih).round() as u32;
        let w = ((fw * iw).round() as u32).clamp(2, img.width().saturating_sub(x).max(2));
        let h = ((fh * ih).round() as u32).clamp(2, img.height().saturating_sub(y).max(2));
        img = image::imageops::crop_imm(&img, x, y, w, h).to_image();
        crop_x = x as i32;
        crop_y = y as i32;
    }

    // 3. mouse pointer
    if let Some((mx, my)) = cursor {
        let px = (mx - ox as f64).round() as i32 - crop_x;
        let py = (my - oy as f64).round() as i32 - crop_y;
        if px >= 0 && py >= 0 && px < img.width() as i32 && py < img.height() as i32 {
            draw_cursor(&mut img, px, py, scale);
        }
    }

    // 4. optional downscale (thumbnails)
    if let Some(mw) = max_w {
        if img.width() > mw && mw > 0 {
            let h = ((img.height() as u64 * mw as u64) / img.width() as u64).max(1) as u32;
            img = image::imageops::thumbnail(&img, mw, h);
        }
    }

    // 5. encode
    let mut out = Vec::new();
    if format == "png" {
        DynamicImage::ImageRgba8(img)
            .write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
            .map_err(es)?;
    } else {
        let rgb = DynamicImage::ImageRgba8(img).to_rgb8();
        JpegEncoder::new_with_quality(&mut out, quality.clamp(30, 100))
            .encode_image(&rgb)
            .map_err(es)?;
    }
    Ok(out)
}

/// kind = "monitor" | "window". crop = [x, y, w, h] as 0..1 fractions. Returns JPEG or PNG bytes.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn capture_frame(
    window: tauri::WebviewWindow,
    kind: String,
    id: u32,
    crop: Option<[f64; 4]>,
    format: String,
    quality: u8,
    max_w: Option<u32>,
    cursor: bool,
) -> Result<tauri::ipc::Response, String> {
    let cur = if cursor { window.cursor_position().ok().map(|p| (p.x, p.y)) } else { None };
    let bytes = tauri::async_runtime::spawn_blocking(move || capture_blocking(kind, id, crop, format, quality, max_w, cur))
        .await
        .map_err(es)??;
    Ok(tauri::ipc::Response::new(bytes))
}
