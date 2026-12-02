import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Projects Privacy Policy',
  description: 'How UniVerse-City handles information submitted through the Student Projects section.',
};

const sections = [
  {
    title: '1. Information we collect',
    body: [
      'When you sign in to submit or interact with a project, we receive account information made available by Google, such as your name, email address, profile photo and account identifier.',
      'When you submit a project, we collect the project title, description, category, department, the PDF document and cover image you upload, and submission and review details such as status and timestamps.',
      'If you use project interaction features, we may also store your likes, endorsements and comments, together with the account identifier and the time of the interaction.',
    ],
  },
  {
    title: '2. How we use the information',
    body: [
      'We use this information to authenticate students, receive and manage project submissions, review submissions, display approved projects, operate likes and endorsements, respond to support requests, and protect the Projects section against misuse.',
      'Project submissions remain visible to the submitting student and authorised administrators while they are awaiting review. Approved projects are displayed publicly. Public project pages may show the author name, profile photo, department, project description, cover image and project document.',
    ],
  },
  {
    title: '3. Files and service providers',
    body: [
      'Project PDFs and cover images are stored using Cloudflare R2. Google is used for Google sign-in, and Firebase services are used for authentication and project data. These providers process information to provide the services described in this policy and are subject to their own privacy terms.',
      'Approved project documents are made available to visitors through the Projects section. Do not upload confidential, sensitive or personal information in a project document unless you have the right and a clear reason to share it publicly.',
    ],
  },
  {
    title: '4. Sharing and disclosure',
    body: [
      'We do not make pending submissions publicly available. We may share information with the service providers described above, with authorised UniVerse-City administrators who review and manage submissions, or where disclosure is required by law or necessary to protect the service and its users.',
      'Information displayed on an approved project is public and may be viewed, downloaded or copied by visitors. Please consider this before submitting.',
    ],
  },
  {
    title: '5. Retention and deletion',
    body: [
      'We keep project and account-related information for as long as it is reasonably needed to operate the Projects section, maintain submission and moderation records, address disputes or meet legal obligations. The exact retention period may depend on the circumstances.',
      'You may request correction or deletion of your project information. Requests are reviewed before action is taken; some records may need to be retained where required for legitimate operational, security or legal reasons. Deleting a project from the site may not remove copies already downloaded by other people.',
    ],
  },
  {
    title: '6. Your choices and rights',
    body: [
      'You can choose whether to submit a project. Google sign-in is required for submission and for account-based interactions. You may ask us what project-related personal information we hold about you, request correction of inaccurate information, or raise an objection or deletion request, subject to applicable law.',
      'To make a privacy request, email submit@universecityhub.com and include “Privacy Request” in the subject line. Do not send passwords or identity documents unless we specifically explain why they are needed.',
    ],
  },
  {
    title: '7. Security',
    body: [
      'We use access controls and technical measures intended to protect project information and uploaded files. No online service or method of storage can be guaranteed to be completely secure. Please contact us promptly if you believe your account or a project submission has been accessed improperly.',
    ],
  },
  {
    title: '8. Children',
    body: [
      'The Projects section is intended for students who are able to use the service under the rules that apply to them. If you believe a child has provided personal information inappropriately, contact us using the email address above.',
    ],
  },
  {
    title: '9. Changes to this policy',
    body: [
      'We may update this policy as the Projects section changes. The latest version will be published on this page with its updated date.',
    ],
  },
];

export default function ProjectsPrivacyPage() {
  return (
    <main className="min-h-screen bg-[#faf9f6] text-[#343530]">
      <header className="border-b border-[#e8e2d8] bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-5 py-4 sm:px-8">
          <Link href="/projects" className="text-xs font-semibold text-[#542a17] hover:underline">← Back to Projects</Link>
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#987343]">UniVerse-City</span>
        </div>
      </header>

      <article className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#987343]">Student Projects</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight tracking-[-0.035em] text-[#38291c] sm:text-5xl">Privacy Policy</h1>
        <p className="mt-3 text-xs text-[#77766f]">Last updated: 2 December 2026</p>
        <p className="mt-7 max-w-3xl text-sm leading-7 text-[#575852]">
          This policy explains how UniVerse-City handles information when you use the Student Projects section, including signing in, submitting a project, and interacting with approved projects. It applies to the Projects section and should be read together with any notices shown when you use the service.
        </p>

        <div className="mt-9 space-y-8">
          {sections.map((section) => (
            <section key={section.title} className="border-t border-[#e5dfd4] pt-5">
              <h2 className="font-serif text-2xl text-[#38291c]">{section.title}</h2>
              <div className="mt-3 space-y-3">
                {section.body.map((paragraph) => <p key={paragraph} className="text-sm leading-7 text-[#575852]">{paragraph}</p>)}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-[#e8dfd0] bg-[#f1ede5] p-5">
          <h2 className="font-semibold text-[#49301f]">Contact about privacy</h2>
          <p className="mt-2 text-sm leading-6 text-[#66645d]">For questions, access or correction requests, or deletion requests relating to the Projects section, contact:</p>
          <a href="mailto:submit@universecityhub.com?subject=Privacy%20Request" className="mt-2 inline-block text-sm font-semibold text-[#76501f] underline underline-offset-4">submit@universecityhub.com</a>
        </div>

        <p className="mt-8 text-xs leading-6 text-[#85837b]">
          This page describes the current Projects-section practices in plain language. It is not a legal opinion or a statement that UniVerse-City has completed every regulatory requirement. The person or organisation legally responsible for the service should review and complete any required controller details before relying on this notice as its formal privacy policy.
        </p>
        <div className="mt-8 border-t border-[#e5dfd4] pt-5 text-center">
          <Link href="/projects" className="text-xs font-semibold text-[#542a17] hover:underline">Return to Student Projects →</Link>
        </div>
      </article>
    </main>
  );
}
