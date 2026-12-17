import Link from 'next/link'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy policy | Kivilo',
  description:
    'How Kivilo handles property records, photos, signatures and personal data, including storage, sharing, retention and account deletion.',
  alternates: { canonical: '/privacy' },
  robots: { index: true, follow: true },
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 text-gray-800">
      <Link href="/" className="text-sm text-brand-600 hover:underline">← Kivilo</Link>
      <h1 className="mt-8 text-3xl font-semibold">Privacy policy</h1>
      <p className="mt-2 text-sm text-gray-500">Last updated 17 December 2026</p>

      <p className="mt-6 leading-relaxed">
        Kivilo is operated by NotTooSweetLabs Pte. Ltd. in Singapore. For privacy
        questions, access or correction requests, or help deleting an account, email{' '}
        <a className="text-brand-600 underline" href="mailto:support@kivilo.app">
          support@kivilo.app
        </a>.
      </p>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 className="text-xl font-semibold">Information we handle</h2>
        <p>
          To provide property condition reports and maintenance records, we handle
          account names and email addresses; tenancy parties&apos; names, contact details
          and identity information; property addresses, tenancy dates and financial
          terms; photos, narrated video, audio, notes, annotations, inventory entries,
          meter readings and serial numbers; signatures and signing IP addresses; and
          maintenance descriptions, evidence, visits and comments; and optional
          tenancy agreements and other supporting documents, with their submitter and
          submission time, and maintenance clauses and terms confirmed from an agreement. Optional push
          notifications use a device token and notification history.
        </p>
        <p>
          For paid plans, we keep the billing provider, purchase and subscription
          identifiers, plan, seat count, renewal status and paid-through date, linked
          to the account and workspace. We use these records to verify purchases,
          restore access and apply subscription changes.
        </p>
        <p>
          When something goes wrong in the app, we record an error report: the error
          message and where in our code it happened, the page, the app version, your
          browser or device type, and which account was signed in. We do not record
          your IP address in it.
        </p>
        <p>
          The mobile app saves unsent captures, pending edits, error reports not yet
          sent and previously viewed inspection data on your device so you can work without a connection. It also
          stores your sign-in session there.
        </p>
        <p>
          We record which screens signed-in web and mobile users open, when, and which account
          is signed in, to understand use and improve Kivilo. These records use screen
          categories, without property addresses, report links, page queries, photos,
          free text or IP addresses. Unsent screen events wait on your device until a
          connection is available.
        </p>
        <p>
          On our public website, a first-party cookie remembers your first public landing page
          and a recognized source, medium or registered campaign for up to 30 days. It contains
          no account identifier, full referring URL, search terms or arbitrary query parameters.
          If you create an account, we associate those limited categories with its verified
          signup time and whether you later complete a report or make a live payment, to
          understand which sources bring people who use Kivilo. We do not use this cookie
          to read private reports or follow you across unrelated websites.
        </p>
        <p>
          When an agent uses Marketing Studio or publishes a public property listing page
          (<code className="text-sm">/l/[slug]</code>) or an unbranded co-broke link
          (<code className="text-sm">/l/cb/[token]</code>), we handle uploaded listing photos,
          enhanced or virtually staged variants (including follow-up refinement requests),
          generated copy, floor plans, optional agent contact details (omitted on co-broke links),
          aggregated page interaction counts, and enquiries submitted by prospective viewers
          (their name, contact details, message and a one-way network address hash for abuse
          rate limiting). When a signed-in user contacts in-app support, we keep those support
          messages and troubleshooting context to respond to the request.
        </p>
      </section>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 id="client-checks" className="text-xl font-semibold">Client checks (CEA due diligence)</h2>
        <p>
          Estate agents in Singapore must verify who their clients are before a deal. When an agent
          uses Kivilo for this, we handle the client&apos;s full name, identity document type and
          number, nationality, date of birth, residential address and declaration about public
          positions; the screening results, the agent&apos;s decision and reason for each possible
          match, and the agent&apos;s confirmation that they saw the original document; the risk
          assessment, including any source of funds recorded; and a dated record of each step.
        </p>
        <p>
          The identity number is encrypted separately from the rest of the database and is only
          ever shown with its last four characters. Kivilo never asks for a photo of the document.
          For client checks, the agent and their agency decide why and how the information is used,
          and we process it on their behalf. A client who wants to see or correct their record can
          ask their agent, or contact us and we will help.
        </p>
        <p>
          The particulars are screened against the United Nations Security Council Consolidated
          List and the First Schedule of the Terrorism (Suppression of Financing) Act, which we
          download and check within Kivilo, and against a politically exposed persons database
          provided by Dilisense. The record is visible to the agent who made the check, agents
          working the client&apos;s tenancy, and the owners and managers of the agent&apos;s
          agency. Kivilo does not tell the client the outcome of screening. The law can require an
          agent to report a suspicious transaction to the authorities.
        </p>
      </section>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 className="text-xl font-semibold">How we use it</h2>
        <p>
          We use this information to sign users in, preserve and organize evidence,
          record and review inspections, record signatures, provide private report links,
          compare check-out with check-in, manage maintenance, send account and service
          messages, understand use, find and fix faults in Kivilo, and handle support and deletion
          requests.
        </p>
        <p>
          When an agent explicitly chooses to scan a Tenancy Agreement during setup,
          the uploaded agreement pages (including party personal, contact, identity and
          financial details written in the document) are sent transiently to Google
          Gemini to pre-fill tenancy fields and highlight clauses for the agent to
          review before saving. Kivilo does not store the scanned agreement pages
          during setup scanning; once setup completes, a single uploaded agreement file
          may be attached to the tenancy&apos;s Supporting Documents. Signed condition
          reports are never sent to AI. Separately, Kivilo can read text from an
          uploaded tenancy agreement PDF to help locate maintenance clauses for an
          agent or landlord to review and confirm before they become a repair-proposal
          default, using PDF text extraction rather than an AI service. Scanned pages
          can be entered manually.
        </p>
      </section>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 className="text-xl font-semibold">Service providers and sharing</h2>
        <p>
          PlanetScale hosts our primary PostgreSQL database and authentication session records in
          Singapore, with automated backups in the selected project region. Cloudflare R2 provides
          private object storage with expiring signed links for inspection photos and videos,
          floor plans, supporting documents, and Marketing Studio assets. Vercel hosts the web
          application and API in a Singapore function region, while platform operations and logs
          may process data in other countries. Resend delivers six-digit sign-in codes, report
          links, enquiry alerts and service emails and stores delivery logs in the United States.
          Google Gemini powers optional Marketing Studio features (virtual staging, lighting
          enhancement, room detection and listing copy suggestions), optional Tenancy Agreement
          scanning during setup (receiving uploaded agreement pages, including party personal,
          contact, identity and financial details written in the document, transiently to pre-fill
          tenancy fields and highlight clauses for review, without Kivilo storing those files
          during setup scanning; once setup completes, a single uploaded agreement file may be
          attached to the tenancy&apos;s Supporting Documents), and first-line in-app support
          replies when an agent chooses to use them; signed condition reports are never sent to AI. Google Places
          API (New) assists with Malaysian property address autocomplete and geocoding; only
          property search queries and addresses are sent, never tenant or landlord personal
          details. Firebase Cloud
          Messaging and Apple Push Notification service route optional mobile notifications;
          Firebase may process data globally. Dilisense, in Switzerland, receives a client&apos;s name and date of birth for each
          client check to search its politically exposed persons records, and says it does not log
          these requests. Airwallex processes web subscriptions and virtual staging credit packs
          (and Stripe processes existing web subscriptions); Apple and Google process subscriptions
          bought through their app stores. These payment providers handle card and store payment
          details directly; we never see or store a card number. Telegram delivers internal
          operator notifications for escalated support chats and account-deletion requests.
        </p>
        <p>
          We keep report and tenancy media in a private Cloudflare R2 bucket. Anyone who holds a
          private report link can view that report until the inspector revokes the
          link; report photos use expiring signed URLs.
        </p>
        <p>
          Supporting documents are separate from condition reports and their PDFs.
          Only the tenancy&apos;s landlord, tenant and agents with current tenancy
          access can open them after signing in. They are not included in a shared
          report link. Files waiting to upload stay on the device for the signed-in
          account until the upload is confirmed.
        </p>
      </section>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 id="retention" className="text-xl font-semibold">Retention</h2>
        <p>
          We keep signed condition reports, their evidence, signatures, published
          assessments and related tenancy records while needed to provide the parties
          with a reliable handover record, resolve a tenancy claim or dispute, or meet
          another legal or business obligation. We keep unsigned inspections involving
          another party while needed to complete or review their shared handover or
          resolve a related claim. We keep maintenance history and evidence while
          needed to coordinate or verify work or resolve a related claim. Supporting
          documents follow the same retention purposes as their related tenancy records.
          When an agent opts in to scan a Tenancy Agreement during setup, the uploaded
          agreement pages (including party personal, contact, identity and financial
          details written in the document) are sent transiently to Google Gemini for
          extraction and are not stored by Kivilo during setup scanning; once setup
          completes, a single uploaded agreement file may be attached to the
          tenancy&apos;s Supporting Documents and retained with that tenancy.
        </p>
        <p>
          We review those purposes when a tenancy ends, when we handle a deletion
          request, and in regular record reviews. When none applies, we delete the
          information or remove its link to an identifiable person. We keep a limited
          record of a deletion request while needed to demonstrate fulfillment or
          resolve a complaint, then remove or de-identify it. We delete error reports
          and screen usage events 90 days after they are recorded.
        </p>
        <p>
          Client check records are kept for five years after the agent&apos;s business
          relationship with the client ends, because estate agents must keep customer due
          diligence records for that long, and are then deleted. Deleting either the agent&apos;s
          or the client&apos;s Kivilo account does not remove them sooner.
        </p>
        <p>
          The acquisition cookie expires 30 days after the first recorded visit. You can
          remove it in your browser settings. Account-linked acquisition categories and
          first report and payment milestones are kept while your account remains open
          and removed when we fulfill account deletion. Payment providers retain their
          own payment records separately. We keep subscription transaction records and
          retired Apple purchase bindings to reconcile billing and prevent purchases
          from being reassigned after account deletion. These records can retain
          transaction and workspace identifiers.
        </p>
        <p>
          Some service-provider copies can remain after deletion from Kivilo&apos;s
          active records. Resend retains email and delivery logs for 30 days on its standard
          plans, with seven-day backups; PlanetScale&apos;s database backup retention depends on
          the active database plan; and deleted Cloudflare R2 objects are purged after deletion-bin
          (up to 30 days) and upload expiry windows end. Firebase can keep
          a device installation ID until a separate deletion request is made to it,
          then remove it from live and backup systems within 180 days. Kivilo does not
          currently request that separate deletion when an account is closed.
        </p>
      </section>

      <section className="mt-8 space-y-3 leading-relaxed">
        <h2 className="text-xl font-semibold">Account and device deletion</h2>
        <p>
          Request account deletion in the app under Account (tap your initials at the top left) or on our{' '}
          <Link href="/delete-account" className="text-brand-600 underline">
            account deletion page
          </Link>. If you cannot sign in, email us from your account address. We
          acknowledge requests and aim to complete them within 30 days. When we
          fulfill a request, we remove the sign-in account, contact and identity
          fields, support chat threads, staging credit ledger entries, our push-device
          registration, account-specific notification history, error reports, acquisition and
          conversion records, and screen usage events recorded while you were signed in, and we
          unpublish public listings and clear viewer enquiries on properties belonging solely to
          that account. We remove unsigned drafts that belong solely to the requesting account and
          verify that their stored media is removed after outstanding upload links expire. We
          cancel invoiced team plans and Google Play Pro plans you pay for. Apple subscriptions
          must be canceled in your Apple account&apos;s subscription settings; deleting
          your Kivilo account does not cancel Apple&apos;s recurring charge. You can
          request account deletion without first canceling a subscription.
        </p>
        <p>
          Signed reports and unsigned work involving another party may retain your
          name and contributions while the purposes above still apply. Client check records stay
          for the period the law requires, described under Retention. Our completion
          email notes that shared records may remain; contact us to ask which of your
          records remain.
        </p>
        <p>
          Signing out or requesting account deletion does not currently erase unsent
          captures, pending edits, unsent error reports or previously viewed inspection
          data from your phone.
          Those files are kept in app storage separately for each account. Clear
          Kivilo&apos;s app storage or uninstall it to remove them from that device;
          doing so permanently discards any evidence that has not uploaded.
        </p>
      </section>

      <section id="malaysia-pdpa" className="mt-10 space-y-4 border-t border-gray-200 pt-8 leading-relaxed">
        <h2 className="text-xl font-semibold">
          Malaysia Personal Data Protection Notice / Notis Perlindungan Data Peribadi Malaysia
        </h2>
        <p className="text-sm text-gray-600">
          Provided in English and Bahasa Malaysia in accordance with Section 7(3) of the Personal
          Data Protection Act 2010 (as amended).
        </p>

        <div className="space-y-3">
          <h3 className="text-base font-semibold">English</h3>
          <p>
            NotTooSweetLabs Pte. Ltd. operates Kivilo from Singapore. When you, your property agent,
            landlord or tenant use Kivilo for a Malaysian property, we process account details
            (name, email address for 6-digit OTP sign-in, optional phone number and REN details),
            property and tenancy records (Malaysian address and postcode, unit details, Ringgit
            Malaysia rent, deposit and repair caps, room inventories, photos, videos, annotations,
            utility meter notes, electronic signatures, signing IP addresses, repair cases and
            uploaded tenancy documents), optional Marketing Studio assets and listing enquiries
            (including branded <code className="text-sm">/l/[slug]</code> and unbranded co-broke{' '}
            <code className="text-sm">/l/cb/[token]</code> views), and device, offline-queue,
            diagnostic and store or Airwallex billing identifiers. Kivilo&apos;s Singapore CEA
            client check module is disabled on Malaysian properties.
          </p>
          <p>
            An email address is required to sign in, and a property address plus landlord and tenant
            names are needed to create a condition report. Financial figures, supporting documents,
            push notifications and Marketing Studio uploads are optional, though skipping them
            limits those features.
          </p>
          <p>
            Under PDPA Section 129, your data may be processed outside Malaysia under contractual
            safeguards by our primary database (PlanetScale) and web API (Vercel) in Singapore,
            private media storage (Cloudflare R2), service email delivery (Resend in the United
            States), Malaysian address lookup (Google Places API (New), receiving property search
            queries and addresses only), optional AI processing when explicitly chosen by an agent
            (Google Gemini for Marketing Studio image and copy features, first-line in-app support
            replies, and optional Tenancy Agreement scanning during setup, where uploaded agreement
            pages including party personal, contact, identity and financial details written in the
            document are sent transiently to Google Gemini for extraction and are not stored by
            Kivilo during setup scanning, though a single uploaded agreement file may be attached
            to the tenancy&apos;s Supporting Documents once setup completes; signed condition
            reports are never sent to AI), push routing (Firebase and
            Apple Push Notification service) and payment providers (Airwallex, Apple and Google).
          </p>
          <p>
            You may request access to or correction of your personal data, request data portability
            under PDPA Section 43A (via direct signed PDF export or by requesting a portable export),
            withdraw consent for optional processing, limit direct marketing, or request account
            deletion at{' '}
            <Link href="/delete-account" className="text-brand-600 underline">
              /delete-account
            </Link>{' '}
            or by emailing our privacy contact at{' '}
            <a className="text-brand-600 underline" href="mailto:support@kivilo.app">
              support@kivilo.app
            </a>. Shared records and statutory retention items may remain after account closure
            where counterparties hold joint access or legal retention applies.
          </p>
        </div>

        <div className="space-y-3 pt-2" lang="ms">
          <h3 className="text-base font-semibold">Bahasa Malaysia</h3>
          <p>
            NotTooSweetLabs Pte. Ltd. mengendalikan Kivilo dari Singapura. Apabila anda, ejen
            hartanah, pemilik rumah atau penyewa menggunakan Kivilo bagi hartanah di Malaysia, kami
            memproses rekod akaun (nama, alamat e-mel untuk log masuk kod OTP 6 digit, nombor
            telefon pilihan dan butiran REN), rekod hartanah dan penyewaan (alamat dan poskod
            Malaysia, butiran unit, sewa, deposit dan had pembaikan dalam Ringgit Malaysia,
            inventori bilik, gambar, video, anotasi, bacaan meter utiliti, tandatangan elektronik,
            alamat IP tandatangan, rekod pembaikan dan dokumen penyewaan yang dimuat naik), aset
            Marketing Studio pilihan serta pertanyaan penyenaraian (termasuk tontonan pautan
            berjenama <code className="text-sm">/l/[slug]</code> dan pautan co-broke tanpa jenama{' '}
            <code className="text-sm">/l/cb/[token]</code>), serta rekod peranti, barisan luar
            talian, diagnostik dan pengenal pengebilan kedai aplikasi atau Airwallex. Modul semakan
            pelanggan CEA Singapura dinyahaktifkan bagi hartanah di Malaysia.
          </p>
          <p>
            Alamat e-mel diperlukan untuk log masuk, manakala alamat hartanah serta nama pemilik
            dan penyewa diperlukan untuk mencipta laporan keadaan rumah. Butiran kewangan, dokumen
            sokongan, pemberitahuan peranti dan muat naik Marketing Studio adalah pilihan, namun
            melangkauinya akan mengehadkan ciri berkaitan.
          </p>
          <p>
            Di bawah Seksyen 129 PDPA, data anda boleh diproses di luar Malaysia di bawah
            perlindungan keselamatan data berasaskan kontrak oleh pangkalan data utama kami
            (PlanetScale) dan API web (Vercel) di Singapura, storan media peribadi (Cloudflare R2),
            penghantaran e-mel perkhidmatan (Resend di Amerika Syarikat), carian alamat Malaysia
            (Google Places API (New), yang hanya menerima carian dan alamat hartanah), pemprosesan
            AI pilihan apabila dipilih secara jelas oleh ejen (Google Gemini untuk ciri imej dan
            teks Marketing Studio, balasan sokongan dalam aplikasi barisan pertama, serta imbasan
            Perjanjian Penyewaan pilihan semasa persediaan, di mana halaman perjanjian yang dimuat
            naik termasuk butiran peribadi, hubungan, identiti dan kewangan pihak yang tertulis
            dalam dokumen dihantar secara sementara kepada Google Gemini untuk pengekstrakan dan
            tidak disimpan oleh Kivilo semasa imbasan persediaan, namun satu fail perjanjian yang
            dimuat naik boleh dilampirkan kepada Dokumen Sokongan penyewaan selepas persediaan
            selesai; laporan keadaan yang telah ditandatangani tidak pernah dihantar kepada AI),
            pemberitahuan (Firebase dan
            Apple Push Notification service) serta penyedia pembayaran (Airwallex, Apple dan Google).
          </p>
          <p>
            Anda berhak memohon akses atau pembetulan data peribadi, memohon mudah alih data di
            bawah Seksyen 43A PDPA (melalui eksport PDF bertandatangan secara terus atau permintaan
            eksport mudah alih), menarik balik persetujuan bagi pemprosesan pilihan, mengehadkan
            pemasaran langsung, atau memohon pemadaman akaun di{' '}
            <Link href="/delete-account" className="text-brand-600 underline">
              /delete-account
            </Link>{' '}
            atau melalui e-mel ke hubungan privasi kami di{' '}
            <a className="text-brand-600 underline" href="mailto:support@kivilo.app">
              support@kivilo.app
            </a>. Rekod yang telah dikongsi dengan pihak lain atau rekod yang perlu dikekalkan di
            bawah kewajipan undang-undang boleh terus disimpan selepas penutupan akaun.
          </p>
        </div>
      </section>

      <p className="mt-10 border-t border-gray-200 pt-6 text-sm">
        Questions about this policy?{' '}
        <Link href="/support" className="text-brand-600 underline">Contact support</Link>. See also our{' '}
        <Link href="/terms" className="text-brand-600 underline">terms of service</Link>.
      </p>
    </main>
  )
}
