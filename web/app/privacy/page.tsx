import type { Metadata } from "next";
import { LegalPage, LegalSection } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Privacy Policy — Kuo",
  description: "How Kuo collects, uses, and protects your data.",
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" lastUpdated="July 28, 2026">
      <p>
        Kuo is a social app for university students in Ghana. This policy explains, in plain
        language, what information we collect, how we use it, and the control you have over it.
      </p>

      <LegalSection title="What we collect">
        <ul className="list-disc pl-5 flex flex-col gap-1.5">
          <li>
            <strong>Account information:</strong> your university email address, and the profile
            details you add — your name, year, and school.
          </li>
          <li>
            <strong>Content you create:</strong> posts, photos, voice notes, stories, comments,
            event responses, and direct messages.
          </li>
          <li>
            <strong>Usage information:</strong> how you use the app (for example, the features you
            interact with), which helps us fix problems and improve Kuo.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Anonymous posts">
        <p>
          When you post anonymously, other students can&rsquo;t see who wrote it — your name and
          profile are hidden from them. But anonymous doesn&rsquo;t mean untraceable: the post is
          still linked to your account on our systems. This lets our moderation team act on
          anonymous content that breaks the rules, and lets us respond if we&rsquo;re legally
          required to.
        </p>
      </LegalSection>

      <LegalSection title="Direct messages">
        <p>
          DMs are private between the people in the conversation — they aren&rsquo;t shown publicly
          or to other students. If a message is reported to us, our moderation team may review it to
          keep people safe.
        </p>
      </LegalSection>

      <LegalSection title="Where your data is stored">
        <p>
          Your data is stored on Supabase infrastructure, with security and access controls managed
          by our team. We only keep what we need to run the service.
        </p>
      </LegalSection>

      <LegalSection title="Your rights (Ghana Data Protection Act, 2012 — Act 843)">
        <p>Under Act 843, you have the right to:</p>
        <ul className="list-disc pl-5 flex flex-col gap-1.5">
          <li>access the personal data we hold about you;</li>
          <li>correct inaccurate information;</li>
          <li>have your data deleted.</li>
        </ul>
        <p>
          You can delete your account and its data at any time in the app under{" "}
          <strong>Profile → Safety</strong>. For anything else, contact us at the address below.
        </p>
      </LegalSection>

      <LegalSection title="Safety tools">
        <p>
          You can report any post, message, or account that breaks the rules, and block anyone you
          don&rsquo;t want to hear from. Reports go to our moderation team.
        </p>
      </LegalSection>

      <LegalSection title="Contact">
        <p>
          Questions about this policy or your data? Email us at{" "}
          <a href="mailto:privacy@kuo.app" className="underline underline-offset-2">
            privacy@kuo.app
          </a>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
