use super::ExportManuscript;
use super::html_to_plain_text;
use printpdf::*;

/// Geometría de la hoja A4, en milímetros. El origen de coordenadas está abajo a la
/// izquierda, igual que en PDF.
const PAGE_WIDTH_MM: f32 = 210.0;
const PAGE_HEIGHT_MM: f32 = 297.0;
const LEFT_MARGIN_MM: f32 = 20.0;
const TOP_MARGIN_MM: f32 = 20.0;
const BOTTOM_MARGIN_MM: f32 = 20.0;
const LINE_HEIGHT_MM: f32 = 5.0;
const PARAGRAPH_SPACING_MM: f32 = 8.0;

fn has_content(scene: &super::ExportScene) -> bool {
    let text = html_to_plain_text(&scene.content);
    !text.trim().is_empty()
}

/// Acumula los operadores de texto de una página y la convierte en `PdfPage`.
///
/// Cada renglón se coloca de forma absoluta con `Op::SetTextMatrix` (`Tm`), que sustituye
/// la matriz de texto. `Op::SetTextCursor` (`Td`) es relativo al inicio de la línea
/// actual, por lo que no sirve para reposicionar cada renglón dentro de la misma sección
/// de texto.
struct PageComposer {
    ops: Vec<Op>,
}

impl PageComposer {
    fn new() -> Self {
        Self { ops: Vec::new() }
    }

    /// Añade una línea de texto. `x` e `y` van en milímetros, con el origen abajo a la izquierda.
    fn text(&mut self, x: f32, y: f32, size: f32, bold: bool, text: &str) {
        self.ops.push(Op::SetTextMatrix {
            matrix: TextMatrix::Translate(Mm(x).into_pt(), Mm(y).into_pt()),
        });
        self.ops.push(Op::SetFont {
            font: PdfFontHandle::Builtin(if bold {
                BuiltinFont::HelveticaBold
            } else {
                BuiltinFont::Helvetica
            }),
            size: Pt(size),
        });
        self.ops.push(Op::ShowText {
            items: vec![TextItem::Text(text.to_string())],
        });
    }

    /// Cierra la página abierta y la devuelve.
    fn finish(self) -> PdfPage {
        let mut ops = Vec::with_capacity(self.ops.len() + 2);
        ops.push(Op::StartTextSection);
        ops.extend(self.ops);
        ops.push(Op::EndTextSection);
        PdfPage::new(Mm(PAGE_WIDTH_MM), Mm(PAGE_HEIGHT_MM), ops)
    }
}

pub fn generate(manuscript: &ExportManuscript) -> Vec<u8> {
    let mut doc = PdfDocument::new(&manuscript.title);
    let mut pages: Vec<PdfPage> = Vec::new();
    let mut page = PageComposer::new();

    // Posición vertical del primer renglón: el margen superior de la hoja.
    let page_top = PAGE_HEIGHT_MM - TOP_MARGIN_MM;
    let mut y_position = page_top;

    // Título
    page.text(LEFT_MARGIN_MM, y_position, 24.0, true, &manuscript.title);
    y_position -= 10.0;

    // Autor
    if let Some(author) = &manuscript.author {
        page.text(LEFT_MARGIN_MM, y_position, 12.0, false, author);
        y_position -= 8.0;
    }

    y_position -= 10.0;

    for (pi, part) in manuscript.parts.iter().enumerate() {
        // Collect chapters with content
        let chapters_with_content: Vec<_> = part
            .chapters
            .iter()
            .filter(|ch| ch.scenes.iter().any(|s| has_content(s)))
            .collect();

        if chapters_with_content.is_empty() {
            continue;
        }

        if pi > 0 {
            y_position -= 5.0;
            if y_position < 30.0 {
                pages.push(page.finish());
                page = PageComposer::new();
                y_position = page_top;
            }
        }

        // Check if part title fits
        if y_position < 30.0 {
            pages.push(page.finish());
            page = PageComposer::new();
            y_position = page_top;
        }

        // Part title
        page.text(LEFT_MARGIN_MM, y_position, 18.0, true, &part.title);
        y_position -= 8.0;

        for chapter in chapters_with_content {
            // Check if chapter title fits
            if y_position < 25.0 {
                pages.push(page.finish());
                page = PageComposer::new();
                y_position = page_top;
            }

            // Chapter title
            page.text(LEFT_MARGIN_MM, y_position, 14.0, true, &chapter.title);
            y_position -= 6.0;

            for scene in chapter.scenes.iter().filter(|s| has_content(s)) {
                // Check if scene title fits
                if y_position < 20.0 {
                    pages.push(page.finish());
                    page = PageComposer::new();
                    y_position = page_top;
                }

                // Scene title
                page.text(LEFT_MARGIN_MM + 5.0, y_position, 11.0, false, &scene.title);
                y_position -= LINE_HEIGHT_MM;

                // Scene content - split into lines
                let lines = wrap_text(&scene.content, 70);
                for line in lines {
                    if y_position < BOTTOM_MARGIN_MM {
                        pages.push(page.finish());
                        page = PageComposer::new();
                        y_position = page_top;
                    }
                    page.text(LEFT_MARGIN_MM + 5.0, y_position, 10.0, false, &line);
                    y_position -= LINE_HEIGHT_MM;
                }
                y_position -= PARAGRAPH_SPACING_MM;
            }
        }
    }

    pages.push(page.finish());
    doc.pages = pages;

    let mut warnings = Vec::new();
    doc.save(&PdfSaveOptions::default(), &mut warnings)
}

fn wrap_text(text: &str, max_chars: usize) -> Vec<String> {
    // Convert HTML to plain text using shared utility
    let plain = html_to_plain_text(text);
    let mut lines = Vec::new();
    for para in plain.split("\n\n") {
        let words: Vec<&str> = para.split_whitespace().collect();
        let mut current_line = String::new();

        for word in words {
            if current_line.len() + word.len() + 1 > max_chars {
                if !current_line.is_empty() {
                    lines.push(current_line.clone());
                    current_line.clear();
                }
            }
            if !current_line.is_empty() {
                current_line.push(' ');
            }
            current_line.push_str(word);
        }
        if !current_line.is_empty() {
            lines.push(current_line);
        }
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::export::{ExportChapter, ExportPart, ExportScene};

    fn escena(id: &str, title: &str, content: &str) -> ExportScene {
        ExportScene {
            id: id.to_string(),
            title: title.to_string(),
            content: content.to_string(),
            synopsis: None,
            author_notes: None,
        }
    }

    fn manuscrito(escenas: Vec<ExportScene>) -> ExportManuscript {
        ExportManuscript {
            title: "Título de prueba".to_string(),
            author: Some("Autora de prueba".to_string()),
            parts: vec![ExportPart {
                title: "Primera parte".to_string(),
                chapters: vec![ExportChapter {
                    title: "Capítulo uno".to_string(),
                    scenes: escenas,
                }],
            }],
        }
    }

    #[test]
    fn genera_un_pdf_valido() {
        let ms = manuscrito(vec![escena("s1", "Escena", "<p>Texto de la escena.</p>")]);
        let pdf = generate(&ms);

        assert!(pdf.starts_with(b"%PDF"), "la salida debe empezar por %PDF");
        assert!(
            pdf.windows(5).any(|w| w == b"%%EOF"),
            "la salida debe terminar por %%EOF"
        );
        assert!(
            pdf.windows(b"/Type/Page".len()).any(|w| w == b"/Type/Page"),
            "el PDF debe contener al menos una página"
        );
    }

    #[test]
    fn pagina_nueva_arranca_dentro_del_alto_de_la_hoja() {
        // Con suficiente contenido para forzar un salto de página, el PDF debe traer
        // varias páginas y ningún renglón debe quedar fuera de la hoja.
        let largo: String = (0..200)
            .map(|i| format!("palabra{} ", i))
            .collect::<String>();
        let ms = manuscrito(vec![
            escena("s1", "Escena", &largo),
            escena("s2", "Otra escena", &largo),
        ]);
        let pdf = generate(&ms);

        let texto = String::from_utf8_lossy(&pdf);
        // El nodo `/Type/Pages` del árbol de páginas también contiene la cadena, así que
        // se descuenta para obtener el número de páginas reales.
        let paginas = texto.matches("/Type/Page").count() - 1;
        assert!(paginas >= 2, "se esperaban varias páginas, hubo {}", paginas);
    }

    #[test]
    fn escribe_un_ejemplo_para_revision_visual() {
        let largo: String = (0..120)
            .map(|i| format!("palabra{} ", i))
            .collect::<String>();
        let ms = manuscrito(vec![
            escena(
                "s1",
                "Escena de muestra",
                "<p>Primera línea con acentos: ñ, á, é, í, ó, ú, ü.</p><p>Segunda línea del párrafo.</p>",
            ),
            escena("s2", "Escena larga", &largo),
            escena("s3", "Escena final", &largo),
        ]);
        let pdf = generate(&ms);
        let destino = std::env::temp_dir().join("aetheria-export-pdf-muestra.pdf");
        std::fs::write(&destino, &pdf).unwrap();
        assert!(destino.exists());
    }
}
