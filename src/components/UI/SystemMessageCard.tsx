import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { Newspaper, Rocket, Trophy } from 'lucide-react';

// Renders a system message body: `[BLOG_POST]slug|title`, `[APP_UPDATE]version`
// (automatic release announcement, server/announceUpdate.js), `[TOURNAMENT]id|name`.
// Returns `null` when the body isn't a system marker — callers fall back to
// plain-text rendering in that case.
export function tryRenderSystemBody(body: string): { node: React.ReactElement; kind: string } | null {
  const blog = body.match(/^\[BLOG_POST\]([^|]+)\|(.+)$/s);
  if (blog) {
    return { kind: 'blog', node: <BlogPostCard slug={blog[1]} title={blog[2]} /> };
  }
  const update = body.match(/^\[APP_UPDATE\](.+)$/s);
  if (update) {
    return { kind: 'update', node: <AppUpdateCard version={update[1].trim()} /> };
  }
  const tour = body.match(/^\[TOURNAMENT\]([^|]+)\|(.+)$/s);
  if (tour) {
    return { kind: 'tournament', node: <TournamentCard id={tour[1]} name={tour[2]} /> };
  }
  return null;
}

function TournamentCard({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  return (
    <Link
      to={`/tournaments/${id}`}
      className="block bg-indigo-50 dark:bg-indigo-900/30 border border-indigo-200 dark:border-indigo-700/50 rounded-lg p-2.5 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
    >
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide font-semibold text-indigo-700 dark:text-indigo-300">
        <Trophy size={13} /> {t.arenaStatusActive}
      </div>
      <div className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
        {name}
      </div>
    </Link>
  );
}

function AppUpdateCard({ version }: { version: string }) {
  const { t } = useI18n();
  return (
    <Link
      to="/news"
      className="block bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700/50 rounded-lg p-2.5 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
    >
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide font-semibold text-emerald-700 dark:text-emerald-300">
        <Rocket size={13} /> {t.appUpdateTitle}
      </div>
      <div className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
        v{version} · {t.appUpdateCta}
      </div>
    </Link>
  );
}

function BlogPostCard({ slug, title }: { slug: string; title: string }) {
  const { t, language } = useI18n();
  const [headline, setHeadline] = useState(title);
  useEffect(() => {
    let active = true;
    import('../../blog/loader').then(({ getPostBySlug }) => {
      if (active) setHeadline(getPostBySlug(slug)?.title[language] || title);
    }).catch(() => { if (active) setHeadline(title); });
    return () => { active = false; };
  }, [slug, language, title]);
  return (
    <Link
      to={`/news/${slug}`}
      className="block bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700/50 rounded-lg p-2.5 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
    >
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide font-semibold text-amber-700 dark:text-amber-300">
        <Newspaper size={13} /> {t.blogNewPost}
      </div>
      <div className="text-sm font-medium text-gray-900 dark:text-white mt-0.5">
        {headline}
      </div>
    </Link>
  );
}

export const SYSTEM_USERNAME = 'Zertz System';

export function isSystemActor(username: string | null | undefined): boolean {
  return username === SYSTEM_USERNAME;
}
