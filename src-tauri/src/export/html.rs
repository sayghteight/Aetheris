use super::{ExportManuscript, ExportOptions};
use super::html_to_plain_text;

fn has_content(scene: &super::ExportScene) -> bool {
    let text = html_to_plain_text(&scene.content);
    !text.trim().is_empty()
}

pub fn generate(manuscript: &ExportManuscript) -> String {
    generate_with_options(manuscript, &ExportOptions::default())
}

pub fn generate_with_options(manuscript: &ExportManuscript, options: &ExportOptions) -> String {
    let mut html = String::new();

    html.push_str(r#"<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title">"#);
    html.push_str(&escape_html(&manuscript.title));
    html.push_str(r#"</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: Georgia, 'Times New Roman', serif;
            line-height: 1.8;
            max-width: 800px;
            margin: 0 auto;
            padding: 2rem;
            color: #1a1a1a;
            background: #fefefe;
        }
        h1 {
            font-size: 2.5rem;
            text-align: center;
            margin-bottom: 0.5rem;
        }
        .author {
            text-align: center;
            font-style: italic;
            color: #666;
            margin-bottom: 3rem;
        }
        h2 {
            font-size: 1.8rem;
            margin-top: 2.5rem;
            margin-bottom: 1rem;
            color: #2c2c2c;
        }
        h3 {
            font-size: 1.3rem;
            margin-top: 1.5rem;
            margin-bottom: 0.75rem;
            color: #3a3a3a;
        }
        .scene {
            margin-bottom: 1.5rem;
        }
        .scene-title {
            font-weight: bold;
            margin-bottom: 0.5rem;
        }
        .synopsis {
            font-style: italic;
            color: #666;
            margin-bottom: 0.75rem;
            padding-left: 1em;
        }
        .author-notes {
            color: #888;
            font-size: 0.9em;
            margin-top: 0.75rem;
            padding: 0.5em 1em;
            background: #f5f5f5;
            border-left: 3px solid #ccc;
        }
        p { margin-bottom: 1rem; text-indent: 1.5em; }
        p:first-of-type { text-indent: 0; }
        hr { border: none; border-top: 1px solid #ddd; margin: 2rem 0; }
        .chapter-break { text-align: center; margin: 2rem 0; color: #999; }
    </style>
</head>
<body>
"#);

    html.push_str("    <h1>");
    html.push_str(&escape_html(&manuscript.title));
    html.push_str("</h1>\n");

    if let Some(author) = &manuscript.author {
        html.push_str("    <p class=\"author\">");
        html.push_str(&escape_html(author));
        html.push_str("</p>\n");
    }

    for (pi, part) in manuscript.parts.iter().enumerate() {
        // Collect chapters with content
        let chapters_with_content: Vec<_> = part.chapters.iter()
            .filter(|ch| ch.scenes.iter().any(|s| has_content(s)))
            .collect();

        if chapters_with_content.is_empty() {
            continue;
        }

        if pi > 0 {
            html.push_str("    <hr>\n");
        }

        if options.include_part_titles {
            html.push_str("    <h2>");
            html.push_str(&escape_html(&part.title));
            html.push_str("</h2>\n");
        }

        for chapter in chapters_with_content {
            if options.include_chapter_titles {
                html.push_str("        <h3>");
                html.push_str(&escape_html(&chapter.title));
                html.push_str("</h3>\n");
            }

            for scene in chapter.scenes.iter().filter(|s| has_content(s)) {
                html.push_str("        <div class=\"scene\">\n");

                if options.include_scene_titles {
                    html.push_str("            <p class=\"scene-title\">");
                    html.push_str(&escape_html(&scene.title));
                    html.push_str("</p>\n");
                }

                if options.include_synopsis {
                    if let Some(ref synopsis) = scene.synopsis {
                        if !synopsis.trim().is_empty() {
                            html.push_str("            <p class=\"synopsis\">");
                            html.push_str(&escape_html(synopsis.trim()));
                            html.push_str("</p>\n");
                        }
                    }
                }

                html.push_str(&format_scene_content(&scene.content));

                if options.include_author_notes {
                    if let Some(ref notes) = scene.author_notes {
                        if !notes.trim().is_empty() {
                            html.push_str("            <div class=\"author-notes\">\n");
                            html.push_str("                <strong>Nota del autor:</strong> ");
                            html.push_str(&escape_html(notes.trim()));
                            html.push_str("\n            </div>\n");
                        }
                    }
                }

                html.push_str("        </div>\n");
            }
        }
    }

    html.push_str("</body>\n</html>");
    html
}

fn escape_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn format_scene_content(content: &str) -> String {
    // Si el contenido ya es HTML (de Tiptap), limpiarlo ligeramente y devolverlo
    // Si es texto plano con saltos de línea, envolver en <p>
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    // Si contiene etiquetas HTML al inicio, asumimos que es HTML de Tiptap
    if trimmed.starts_with('<') {
        // El marcado se sanea antes de escribirlo: un `<script>` o un
        // `onerror` guardado en la escena se ejecutaria al abrir el archivo
        // exportado en un navegador.
        let saneado = strip_dangerous_tags(trimmed);
        // Convertir <br> en separadores de párrafo y envolver accordingly
        let with_paragraphs = saneado
            .replace("&nbsp;", " ")
            .replace("\u{00A0}", " ")
            .replace("<br>", "\n")
            .replace("<br/>", "\n")
            .replace("<br />", "\n");
        let paragraphs: Vec<&str> = with_paragraphs
            .split('\n')
            .filter(|p| !p.trim().is_empty())
            .collect();

        paragraphs
            .iter()
            .map(|p| {
                let p = p.trim();
                if p.starts_with('<') {
                    // Ya es HTML (probablemente <p>...</p>), devolverlo indentado
                    format!("            {}\n", p)
                } else {
                    format!("            <p>{}</p>\n", escape_html(p))
                }
            })
            .collect()
    } else {
        // Texto plano — separar por saltos de línea dobles
        let paragraphs: Vec<&str> = trimmed.split("\n\n").filter(|p| !p.trim().is_empty()).collect();
        paragraphs
            .iter()
            .map(|p| format!("            <p>{}</p>\n", escape_html(p.trim())))
            .collect()
    }
}

/// Elimina del contenido las etiquetas que pueden ejecutar codigo o cargar
/// recursos externos, y deja intacto el resto del marcado.
///
/// Se descartan los elementos `script`, `style`, `iframe`, `object`, `embed`,
/// `link`, `meta`, `base` y `form`; en `script` y `style` se tira tambien el
/// contenido, que si no quedaria como texto visible en el archivo exportado.
/// Tambien se descarta cualquier etiqueta que lleve un manejador de evento
/// `on*` (`onerror`, `onclick`, ...).
fn strip_dangerous_tags(html: &str) -> String {
    let mut out = String::with_capacity(html.len());
    let mut rest = html;

    while let Some(open) = rest.find('<') {
        out.push_str(&rest[..open]);
        let tail = &rest[open..];
        let Some(close) = tail.find('>') else {
            out.push_str(tail);
            break;
        };

        let tag = &tail[..close];
        let name = tag_name(tag);
        let forbidden = matches!(
            name.as_str(),
            "script" | "style" | "iframe" | "object" | "embed" | "link" | "meta" | "base" | "form"
        );

        if !forbidden && !has_event_handler(tag) {
            out.push_str(&tail[..=close]);
            rest = &tail[close + 1..];
            continue;
        }

        // Elemento peligroso: se elimina su etiqueta y, en `script` y `style`,
        // tambien su contenido.
        let despues = &tail[close + 1..];
        let con_cuerpo = (name == "script" || name == "style") && !tag.trim_end().ends_with("/>");
        if con_cuerpo {
            match find_closing_tag(despues, &name) {
                Some(fin) => rest = &despues[fin..],
                // Sin etiqueta de cierre: se descarta lo que queda.
                None => {
                    rest = "";
                    break;
                }
            }
        } else {
            rest = despues;
        }
    }

    out.push_str(rest);
    out
}

/// Nombre del elemento de una etiqueta, en minusculas.
fn tag_name(tag: &str) -> String {
    tag.trim_start()
        .trim_start_matches('<')
        .trim_start_matches('/')
        .split(|c: char| !c.is_ascii_alphabetic())
        .next()
        .unwrap_or("")
        .to_ascii_lowercase()
}

/// Indica si la etiqueta lleva un manejador de evento `on*`.
fn has_event_handler(tag: &str) -> bool {
    let mut rest = tag.trim_start().trim_start_matches('<').trim_start_matches('/');

    // Se salta el nombre del elemento.
    let nombre_len = rest.chars().take_while(|c| c.is_ascii_alphabetic()).count();
    rest = rest[nombre_len..].trim_start();

    while !rest.is_empty() {
        // Nombre del atributo: hasta el `=` o el siguiente espacio.
        let nombre: String = rest.chars().take_while(|c| !c.is_whitespace() && *c != '=').collect();
        rest = rest[nombre.len()..].trim_start();

        // Valor del atributo: entre comillas o hasta el siguiente espacio.
        if rest.starts_with('=') {
            rest = rest[1..].trim_start();
            if let Some(valor) = rest.strip_prefix('"') {
                rest = match valor.find('"') {
                    Some(fin) => valor[fin + 1..].trim_start(),
                    None => "",
                };
            } else if let Some(valor) = rest.strip_prefix('\'') {
                rest = match valor.find('\'') {
                    Some(fin) => valor[fin + 1..].trim_start(),
                    None => "",
                };
            } else {
                rest = rest.split_whitespace().next().unwrap_or("");
            }
        }

        let nombre = nombre.trim_end_matches('/').to_ascii_lowercase();
        if nombre.len() > 2 && nombre.starts_with("on") {
            return true;
        }
    }

    false
}

/// Devuelve el indice justo despues de la etiqueta de cierre `</nombre>`.
fn find_closing_tag(text: &str, name: &str) -> Option<usize> {
    let lower = text.to_ascii_lowercase();
    let needle = format!("</{name}");
    let mut desde = 0;

    while let Some(pos) = lower[desde..].find(&needle) {
        let inicio = desde + pos;
        let fin = inicio + needle.len();

        // El nombre de la etiqueta tiene que terminar en la posicion hallada.
        let es_cierre = lower[fin..]
            .chars()
            .next()
            .map(|c| c.is_whitespace() || c == '>' || c == '/')
            .unwrap_or(true);
        if es_cierre {
            return match lower[fin..].find('>') {
                Some(cierre) => Some(fin + cierre + 1),
                None => Some(text.len()),
            };
        }

        desde = fin;
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// El `script` desaparece entero: tambien su codigo, que si no se
    /// quedaria como texto visible en el archivo exportado.
    #[test]
    fn los_scripts_desaparecen_con_su_codigo() {
        let limpio = strip_dangerous_tags("<p>Antes</p><script>alert('hola')</script><p>Despues</p>");
        assert!(!limpio.contains("script"));
        assert!(!limpio.contains("alert"));
        assert!(limpio.contains("Antes"));
        assert!(limpio.contains("Despues"));
    }

    /// Con los estilos pasa lo mismo: el CSS no se convierte en texto.
    #[test]
    fn los_estilos_desaparecen_con_su_codigo() {
        let limpio = strip_dangerous_tags("<style>p { color: red; }</style><p>Texto</p>");
        assert!(!limpio.contains("style"));
        assert!(!limpio.contains("color"));
        assert!(limpio.contains("<p>Texto</p>"));
    }

    /// Una etiqueta con un manejador de eventos se elimina entera.
    #[test]
    fn las_etiquetas_con_manejadores_se_eliminan() {
        let limpio = strip_dangerous_tags("<img src=\"x\" onerror=\"alert(1)\"><p>Texto</p>");
        assert!(!limpio.contains("onerror"));
        assert!(!limpio.contains("img"));
        assert!(limpio.contains("<p>Texto</p>"));
    }

    /// Los elementos que cargan recursos externos tampoco se exportan.
    #[test]
    fn los_elementos_peligrosos_se_eliminan() {
        let html = "<link rel=\"stylesheet\" href=\"x\"><meta charset=\"utf-8\"><base href=\"/\">\
                    <iframe src=\"x\"></iframe><object data=\"x\"></object><embed src=\"x\">\
                    <form action=\"x\"></form><p>Texto</p>";
        let limpio = strip_dangerous_tags(html);
        for prohibido in ["link", "meta", "base", "iframe", "object", "embed", "form"] {
            assert!(!limpio.contains(&format!("<{}", prohibido)));
        }
        assert!(limpio.contains("<p>Texto</p>"));
    }

    /// El resto del marcado se queda tal cual: una palabra suelta dentro de
    /// un atributo no convierte la etiqueta en peligrosa.
    #[test]
    fn el_resto_del_marcado_no_se_toca() {
        let html = "<p class=\"x\">Hola</p><a href=\"#\" title=\"un onclick de ejemplo\">link</a>";
        let limpio = strip_dangerous_tags(html);
        assert!(limpio.contains("<p class=\"x\">Hola</p>"));
        assert!(limpio.contains("title=\"un onclick de ejemplo\""));
        assert!(limpio.contains("<a href=\"#\""));
    }

    /// El contenido de la escena se sanea antes de escribirlo en el HTML.
    #[test]
    fn el_contenido_de_la_escena_se_sanea_al_exportar() {
        let exportado = format_scene_content("<p>Hola</p><script>alert(1)</script>");
        assert!(!exportado.contains("script"));
        assert!(!exportado.contains("alert"));
        assert!(exportado.contains("Hola"));
    }
}
