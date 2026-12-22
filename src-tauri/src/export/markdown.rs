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
    let mut md = String::new();

    // Title
    md.push_str("# ");
    md.push_str(&manuscript.title);
    md.push_str("\n\n");

    // Author
    if let Some(author) = &manuscript.author {
        md.push_str("*");
        md.push_str(author);
        md.push_str("*\n\n");
    }

    md.push_str("---\n\n");

    for (ci, chapter) in manuscript.chapters.iter().enumerate() {
        // Collect scenes with content
        let scenes_with_content: Vec<_> = chapter.scenes.iter()
            .filter(|s| has_content(s))
            .collect();

        if scenes_with_content.is_empty() {
            continue;
        }

        if ci > 0 {
            md.push_str("\n---\n\n");
        }

        // Chapter title
        if options.include_chapter_titles {
            md.push_str("## ");
            md.push_str(&chapter.title);
            md.push_str("\n\n");
        }

        for scene in scenes_with_content {
            // Scene title
            if options.include_scene_titles {
                md.push_str("**");
                md.push_str(&scene.title);
                md.push_str("**\n\n");
            }

            // Scene content — convertir HTML a texto plano
            let content = html_to_plain_text(&scene.content);
            md.push_str(&content);
            md.push_str("\n\n");

            if options.include_synopsis {
                if let Some(ref synopsis) = scene.synopsis {
                    if !synopsis.trim().is_empty() {
                        md.push_str("*Synopsis: ");
                        md.push_str(synopsis.trim());
                        md.push_str("*\n\n");
                    }
                }
            }

            if options.include_author_notes {
                if let Some(ref notes) = scene.author_notes {
                    if !notes.trim().is_empty() {
                        md.push_str("> **Nota del autor:** ");
                        md.push_str(notes.trim());
                        md.push_str("\n\n");
                    }
                }
            }
        }
    }

    md
}
