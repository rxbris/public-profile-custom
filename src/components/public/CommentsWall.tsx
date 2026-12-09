import { CommentsIcon } from "@/components/icons/WidgetIcons";
import { cardSurfaceStyle, type CardSurface } from "@/lib/card-surface";
import { formatCommentDate, type PublicComment } from "@/lib/comments";
import { DEFAULT_AVATAR } from "@/lib/media-rules";
import { cn } from "@/lib/utils";
import { CommentForm } from "./CommentForm";

/**
 * Mural de comentários (Premium). Só mostra o que o dono aprovou; o formulário é uma ilha no
 * cliente porque depende de quem está vendo (a página é cacheada e igual para todos).
 */
export function CommentsWall({
  username,
  comments,
  open,
  surface,
  className,
}: {
  username: string;
  comments: PublicComment[];
  open: boolean;
  surface: CardSurface;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="mural-titulo"
      className={cn(
        "rounded-[27.5px] border border-white/10 p-5 shadow-2xl motion-safe:animate-[card-in_0.45s_cubic-bezier(0.22,1,0.36,1)_0.1s_backwards]",
        className,
      )}
      style={cardSurfaceStyle(surface)}
    >
      <header className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-white/[0.06]">
          <CommentsIcon className="size-[18px] text-amber-300" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="mural-titulo" className="truncate text-[15px] font-bold text-white">
            Mural
          </h2>
          <p className="truncate text-xs text-neutral-500">
            {comments.length === 0 ? "Seja o primeiro a deixar um recado" : `${comments.length} ${comments.length === 1 ? "recado" : "recados"}`}
          </p>
        </div>
      </header>

      {comments.length > 0 && (
        <ul className="mt-4 max-h-[360px] space-y-2.5 overflow-y-auto pr-1 [scrollbar-width:thin]">
          {comments.map((c) => (
            <li key={c.id} className="flex gap-3 rounded-2xl bg-white/[0.04] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- avatar do autor (R2 ou padrão) */}
              <img
                src={c.author.avatarUrl ?? DEFAULT_AVATAR}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-9 shrink-0 rounded-full border border-white/10 object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <a href={`/${c.author.username}`} className="truncate font-semibold text-white hover:underline">
                    {c.author.displayName}
                  </a>
                  <span className="text-xs text-neutral-500">
                    @{c.author.username} · <time dateTime={c.createdAt}>{formatCommentDate(c.createdAt)}</time>
                  </span>
                </p>
                <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-neutral-200 break-words [overflow-wrap:anywhere]">
                  {c.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {open && <CommentForm username={username} />}
    </section>
  );
}
