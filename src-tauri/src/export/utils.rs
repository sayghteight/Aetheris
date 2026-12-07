/// Converts HTML from Tiptap to plain text, stripping all tags
/// and preserving paragraph breaks
pub fn html_to_plain_text(html: &str) -> String {
    // Normalize line breaks first
    let normalized = html
        .replace("&nbsp;", " ")
        .replace("\u{00A0}", " ")  // Non-breaking space character
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</p>", "\n\n")
        .replace("<p>", "");

    // Strip all remaining HTML tags
    let mut result = String::new();
    let mut in_tag = false;
    for ch in normalized.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => result.push(ch),
            _ => {}
        }
    }

    // Clean up extra whitespace and normalize paragraph breaks
    let lines: Vec<&str> = result.split('\n').collect();
    lines
        .iter()
        .filter(|l| !l.trim().is_empty())
        .map(|l| l.trim())
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// Quita la marca de las menciones a personajes.
///
/// En el editor una mencion se escribe como `@Nombre` y se guarda como
/// `<span data-character-mention ...>@Nombre</span>`. La arroba es una ayuda
/// para escribir mientras se redacta, pero en un manuscrito exportado solo
/// debe quedar el nombre: un borrador que se pasa a editorial no puede
/// llevar las arrobas.
///
/// El span se sustituye por su texto, de modo que en HTML, Markdown, Word,
/// PDF y TXT el resultado es el mismo.
pub fn strip_mentions(html: &str) -> String {
    let mut result = String::with_capacity(html.len());
    let mut rest = html;

    loop {
        let Some(start) = rest.find("<span") else {
            result.push_str(rest);
            return result;
        };
        result.push_str(&rest[..start]);

        let tail = &rest[start..];
        let Some(tag_end) = find_tag_end(tail) else {
            // Etiqueta sin cerrar: se copia tal cual.
            result.push_str(tail);
            return result;
        };

        if !tail[..tag_end].contains("data-character-mention") {
            // No es una mencion: la etiqueta se deja como estaba.
            result.push_str(&tail[..tag_end + 1]);
            rest = &tail[tag_end + 1..];
            continue;
        }

        let after = &tail[tag_end + 1..];
        let Some(close) = after.find("</span>") else {
            result.push_str(tail);
            return result;
        };

        let inner = &after[..close];
        result.push_str(inner.strip_prefix('@').unwrap_or(inner));
        rest = &after[close + "</span>".len()..];
    }
}

/// Devuelve el indice del `>` que cierra la etiqueta.
///
/// Se ignoran los `>` que estan dentro de comillas, porque un nombre puede
/// contenerlos (`data-name="A > B"`).
fn find_tag_end(tag: &str) -> Option<usize> {
    let mut quote: Option<u8> = None;

    for (i, b) in tag.as_bytes().iter().enumerate() {
        match quote {
            Some(q) => {
                if *b == q {
                    quote = None;
                }
            }
            None => match b {
                b'"' | b'\'' => quote = Some(*b),
                b'>' => return Some(i),
                _ => {}
            },
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn las_menciones_salen_sin_arroba() {
        let html = r#"<p>Kael fue al <span data-character-mention data-id="1" data-name="Kael" data-type="character">@Kael</span> y volvio.</p>"#;
        let limpio = strip_mentions(html);
        assert!(!limpio.contains('@'), "la mencion no debe llevar arroba: {}", limpio);
        assert!(!limpio.contains("data-character-mention"), "el span debe desaparecer: {}", limpio);
        assert!(limpio.contains("Kael fue al Kael y volvio."), "el texto debe seguir ahi: {}", limpio);
    }

    #[test]
    fn las_menciones_no_arrastran_al_resto_del_html() {
        let html = r#"<p><strong>Hola</strong> <span class="otro">@no soy mencion</span></p>"#;
        let limpio = strip_mentions(html);
        assert_eq!(limpio, html, "un span corriente no se toca");
    }

    #[test]
    fn la_arroba_solo_se_quita_al_principio() {
        let html = r#"<span data-character-mention data-name="Kael">@Kael</span>"#;
        assert_eq!(strip_mentions(html), "Kael");

        // Un nombre con arroba dentro se queda intacto.
        let html = r#"<span data-character-mention data-name="K">@Ka@el</span>"#;
        assert_eq!(strip_mentions(html), "Ka@el");
    }

    #[test]
    fn las_menciones_con_atributos_extra_no_se_rompen() {
        // El orden de los atributos varia: los genera el editor y tambien
        // los genera el backend al convertir el texto.
        let html = r#"<span id="a" name="Kael" characterType="character" data-character-mention="" data-id="1" data-name="Kael" data-type="character">@Kael</span>"#;
        assert_eq!(strip_mentions(html), "Kael");
    }
}
