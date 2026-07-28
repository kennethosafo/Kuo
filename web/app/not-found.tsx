import { Wordmark } from "@/components/Wordmark";
import { TicketIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
      <Wordmark size={28} color="var(--color-text)" />
      <div className="w-14 h-14 rounded-full bg-[var(--color-surface-selected)] flex items-center justify-center">
        <TicketIcon size={24} color="var(--color-text-secondary)" />
      </div>
      <p className="text-[var(--color-text-secondary)] text-sm max-w-[280px]">
        This event doesn&rsquo;t exist, or it&rsquo;s no longer available.
      </p>
    </main>
  );
}
