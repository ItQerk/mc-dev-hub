export interface ChangelogSection {
  title: string;
  items: string[];
}

export interface ChangelogRelease {
  /** "Unreleased" or a version such as "1.2.0" */
  version: string;
  date: string | null;
  sections: ChangelogSection[];
}

/**
 * Parses a "Keep a Changelog" markdown file (https://keepachangelog.com):
 * `## [1.2.0] - 2026-01-31`, `### Added`, and `- item` lines (indented lines continue the previous item).
 */
export function parseChangelog(markdown: string): ChangelogRelease[] {
  const releases: ChangelogRelease[] = [];
  let release: ChangelogRelease | null = null;
  let section: ChangelogSection | null = null;
  let item = -1;

  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const rel = /^##\s+\[([^\]]+)\](?:\s*-\s*(\S+))?/.exec(raw);
    if (rel) {
      release = { version: rel[1]!.trim(), date: rel[2] ?? null, sections: [] };
      releases.push(release);
      section = null; item = -1;
      continue;
    }
    if (!release || /^\[[^\]]+\]:\s+\S+/.test(raw)) continue;

    const sec = /^###\s+(.+?)\s*$/.exec(raw);
    if (sec) { section = { title: sec[1]!, items: [] }; release.sections.push(section); item = -1; continue; }

    const bullet = /^[-*]\s+(.*\S)\s*$/.exec(raw);
    if (bullet) {
      if (!section) { section = { title: 'Changes', items: [] }; release.sections.push(section); }
      section.items.push(bullet[1]!);
      item = section.items.length - 1;
      continue;
    }
    const more = /^\s+(?:[-*]\s+)?(\S.*)$/.exec(raw);
    if (more && section && item >= 0) section.items[item] += ' ' + more[1]!.trim();
  }
  return releases.map(r => ({ ...r, sections: r.sections.filter(s => s.items.length) }));
}
