import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Terms of Service — Kuo",
  description: "The rules for using Kuo.",
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" lastUpdated="July 28, 2026">
      <p>
        These terms govern your use of Kuo. By creating an account, you agree to them. We&rsquo;ve
        kept them short and plain — please actually read them.
      </p>

      <LegalSection title="Who can use Kuo">
        <p>
          You must be at least 16 years old and a student at a tertiary institution. You&rsquo;re
          responsible for keeping your account credentials safe and for everything that happens on
          your account.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <p>You agree not to use Kuo to:</p>
        <ul className="list-disc pl-5 flex flex-col gap-1.5">
          <li>harass, threaten, bully, or target anyone;</li>
          <li>post hateful content or content that demeans people;</li>
          <li>post anything illegal, or use the app for illegal activity;</li>
          <li>impersonate another person, or share someone&rsquo;s private information without consent.</li>
        </ul>
        <p>
          We enforce these rules through user reporting, human moderation, and — where necessary —
          suspensions and permanent bans.
        </p>
      </LegalSection>

      <LegalSection title="Anonymous posting">
        <p>
          Anonymous posts hide your identity from other students, but anonymity is not immunity.
          Anonymous content is held to exactly the same rules as everything else, and our moderation
          team can identify and act on accounts behind anonymous posts that break them.
        </p>
      </LegalSection>

      <LegalSection title="Your content">
        <p>
          You own what you post. By posting on Kuo, you give us a non-exclusive license to store,
          display, and share your content within the app and its features (for example, event pages
          and their share links) — that&rsquo;s what makes the service work. We don&rsquo;t sell your
          content or use it outside Kuo.
        </p>
      </LegalSection>

      <LegalSection title="Voice channels, events, and communities">
        <p>
          The same rules apply everywhere on Kuo — including voice channels, event pages, and
          communities. Hosts and community moderators may set additional rules for their own spaces
          and remove people who break them, but Kuo&rsquo;s rules always apply on top.
        </p>
      </LegalSection>

      <LegalSection title="Termination">
        <p>
          You can delete your account at any time in the app under <strong>Profile → Safety</strong>.
          We can suspend or terminate accounts that break these terms, with or without warning where
          the violation is serious.
        </p>
      </LegalSection>

      <LegalSection title="Liability">
        <p>
          Kuo is provided &ldquo;as is.&rdquo; We do our best to keep it running and safe, but
          we&rsquo;re not liable for content posted by users, interruptions to the service, or losses
          arising from your use of it, to the extent permitted by law.
        </p>
      </LegalSection>

      <LegalSection title="Governing law">
        <p>
          These terms are governed by the laws of the Republic of Ghana. Any disputes will be
          handled by the courts of Ghana.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If we change these terms, we&rsquo;ll update the date above. Questions? Email{" "}
          <a href="mailto:privacy@kuo.app" className="underline underline-offset-2">
            privacy@kuo.app
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
