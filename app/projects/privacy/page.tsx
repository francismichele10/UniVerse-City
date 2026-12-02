import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How UniVerse-City handles information across its website, community and student projects.',
};

const sections = [
  {
    title: '1. Who we are',
    body: [
      'UniVerse-City is a student-focused publication and online platform featuring campus news, stories, interviews, community discussions and student projects. This policy applies to visitors and people who use any part of the UniVerse-City website.',
      'UniVerse-City is being developed with the intention of becoming part of the Argnol corporate group. Argnol is currently a proposed parent-company brand. This statement does not represent that Argnol Inc. has been incorporated in Ghana or that a formal subsidiary relationship has already taken legal effect. Any future legal ownership and data-controller details will be updated once the relevant entity is registered and the relationship is formally established.',
    ],
  },
  {
    title: '2. Information we collect',
    body: [
      'Depending on how you use the website, we may receive information you choose to provide, such as your name, email address, profile photo, username, messages, comments, reports, article submissions, project descriptions and files you send to us.',
      'When you sign in with Google or use account-based features, we receive account information made available by the authentication provider, such as your display name, email address, profile photo and account identifier.',
      'We may also process technical and security information generated when the website is used, such as browser and device details, request information and security logs, where these are made available by our hosting and service providers.',
    ],
  },
  {
    title: '3. How we use information',
    body: [
      'We use information to operate and maintain the website; authenticate users; publish and manage stories and projects; provide community features; process likes, comments and reports; respond to messages and submissions; moderate content; protect users and the platform; troubleshoot technical issues; and comply with applicable legal obligations.',
      'We use information only for purposes connected with operating, improving and protecting UniVerse-City, or for another purpose explained to you when the information is collected.',
    ],
  },
  {
    title: '4. Content you make public',
    body: [
      'Stories, comments, community posts, profile details and approved student projects may be visible to other visitors. Public content may be copied, shared, indexed by search engines or retained in copies made by other people. Do not publish information that you do not want to be public.',
      'Project submissions may be reviewed by the UniVerse-City team before publication. Information in a project that is approved for publication, such as its title, description, author name, department, cover image and project document, may be displayed publicly.',
    ],
  },
  {
    title: '5. Project, article and other submissions',
    body: [
      'To submit a student project for consideration, email universecityhub@gmail.com. Include a project description and the relevant supporting files or links. Sending a submission does not guarantee publication; submissions may be reviewed and we may contact you for clarification or permission.',
      'Article, story and other editorial submissions may also be sent to universecityhub@gmail.com. Please include a clear subject line and only attach material you have the right to share.',
      'Please do not email passwords, payment-card details, government identification documents or confidential personal information. Remove personal or sensitive information from documents unless it is essential and you have a lawful reason to share it.',
    ],
  },
  {
    title: '6. Service providers and sharing',
    body: [
      'We use third-party services to provide parts of the website. Depending on the feature, these may include Google for sign-in, Firebase for authentication and application data, and Cloudflare R2 for project files. These providers process information as needed to provide their services and under their own terms and privacy notices.',
      'We may allow authorised UniVerse-City administrators and editors to access information when they need it to review submissions, moderate content, provide support or maintain the platform. We do not sell personal information. We may disclose information where required by law or where reasonably necessary to protect the rights, safety and security of users or the service.',
    ],
  },
  {
    title: '7. Storage, security and international processing',
    body: [
      'Information may be stored or processed in countries other than the country where you are located, depending on the location of our service providers and their infrastructure.',
      'We use access controls and reasonable technical and organisational measures intended to protect information. No website, transmission method or storage system can be guaranteed to be completely secure. Please contact us promptly if you believe your account or information has been accessed improperly.',
    ],
  },
  {
    title: '8. Retention and deletion',
    body: [
      'We keep information for as long as reasonably necessary for the purposes described in this policy, including operating the platform, maintaining moderation and submission records, resolving disputes, protecting the service and meeting legal obligations.',
      'You may ask us to correct or delete personal information, subject to applicable law and legitimate operational, security or record-keeping requirements. Removing public content may not remove copies already downloaded, shared or indexed by other people or services.',
    ],
  },
  {
    title: '9. Your choices and privacy rights',
    body: [
      'Depending on applicable law, you may have rights to request access to personal information, correction of inaccurate information, deletion, or to object to or restrict certain processing. You may also choose not to submit content or use account-based features.',
      'To make a privacy request, email universecityhub@gmail.com with “Privacy Request” in the subject line. Please describe the request and provide enough information for us to identify the relevant account or content. Do not send passwords or identity documents unless we explain why they are necessary.',
    ],
  },
  {
    title: '10. Children and young people',
    body: [
      'UniVerse-City is intended for a student and general audience. If you are under the age at which you can independently consent to online services under the laws that apply to you, use the website with the involvement of a parent or guardian where required. If you believe a child has provided personal information inappropriately, contact us.',
    ],
  },
  {
    title: '11. Third-party links',
    body: [
      'The website may link to third-party websites or services. We do not control their content or privacy practices. Review the privacy notices of those services before providing information to them.',
    ],
  },
  {
    title: '12. Changes to this policy',
    body: [
      'We may update this policy when the website, our services or applicable requirements change. The latest version will be published on this page with its updated date. Continued use of the website after an update means you have had an opportunity to review the revised policy.',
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
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#987343]">Website, Community & Student Projects</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight tracking-[-0.035em] text-[#38291c] sm:text-5xl">Privacy Policy</h1>
        <p className="mt-3 text-xs text-[#77766f]">Last updated: 2 December 2026</p>
        <p className="mt-7 max-w-3xl text-sm leading-7 text-[#575852]">
          This policy explains how UniVerse-City handles information when you visit or use our website, read and submit content, participate in the Community, or explore and submit student projects.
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
          <h2 className="font-semibold text-[#49301f]">Contact UniVerse-City</h2>
          <p className="mt-2 text-sm leading-6 text-[#66645d]">For privacy questions, project submissions, editorial submissions or general enquiries, email:</p>
          <a href="mailto:universecityhub@gmail.com" className="mt-2 inline-block text-sm font-semibold text-[#76501f] underline underline-offset-4">universecityhub@gmail.com</a>
        </div>
        <p className="mt-8 text-xs leading-6 text-[#85837b]">
          This policy is a plain-language description of current intended website practices and is not legal advice. The legally responsible operator should review this policy and confirm the applicable data-controller details and regulatory requirements before relying on it as a formal legal notice.
        </p>
        <div className="mt-8 border-t border-[#e5dfd4] pt-5 text-center">
          <Link href="/projects" className="text-xs font-semibold text-[#542a17] hover:underline">Return to Projects →</Link>
        </div>
      </article>
    </main>
  );
}
