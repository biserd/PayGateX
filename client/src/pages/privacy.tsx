import { PublicHeader } from "@/components/public-header";
import { Footer } from "@/components/Footer";
import { useSEO } from "@/hooks/use-seo";

export default function PrivacyPolicy() {
  
  useSEO({
    title: 'Privacy Policy - PayGate x402',
    description: 'Read how PayGate402 handles account information, API configuration and testnet payment records.',
    path: '/privacy',
    keywords: 'privacy policy, data protection, blockchain privacy, GDPR, data security'
  });

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <PublicHeader />

      {/* Main Content */}
      <main className="relative">
        <div className="container mx-auto px-6 py-12 max-w-4xl">
          <h1 className="text-5xl font-bold text-gray-900 mb-6">
            Privacy Policy
          </h1>
          <p className="text-gray-500 mb-8">Last Updated: October 3, 2025</p>

          <div className="space-y-8 text-gray-600">
            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">1. Information We Collect</h2>
              <p className="mb-4">
                PayGate x402 collects information necessary to provide our API monetization and payment proxy services. This includes:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Account information (organization name, email address)</li>
                <li>API usage data and analytics</li>
                <li>Payment transaction records</li>
                <li>Blockchain wallet addresses for payment processing</li>
                <li>Technical information (IP addresses, browser type, request logs)</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">2. How We Use Your Information</h2>
              <p className="mb-4">We use collected information to:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Provide and maintain our payment proxy services</li>
                <li>Process blockchain payments through the x402 protocol</li>
                <li>Generate analytics and usage reports</li>
                <li>Enforce compliance rules and detect fraud</li>
                <li>Improve our platform and develop new features</li>
                <li>Communicate with you about your account and services</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">3. Data Sharing and Disclosure</h2>
              <p className="mb-4">
                We do not sell your personal information. We may share data with:
              </p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Blockchain networks (Base, Ethereum) for payment verification</li>
                <li>Third-party payment facilitators (Coinbase) for transaction processing</li>
                <li>Service providers who assist in platform operations</li>
                <li>Law enforcement when required by law</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">4. Data Security</h2>
              <p>
                We implement industry-standard security measures including encryption, secure key storage with SHA-256 hashing, and HMAC-SHA256 webhook signing. However, no method of transmission over the internet is 100% secure.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">5. Your Rights</h2>
              <p className="mb-4">You have the right to:</p>
              <ul className="list-disc list-inside space-y-2 ml-4">
                <li>Access your personal information</li>
                <li>Request data correction or deletion</li>
                <li>Export your data</li>
                <li>Opt-out of certain data collection</li>
                <li>Close your account</li>
              </ul>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">6. Cookies and Tracking</h2>
              <p>
                We use cookies and similar technologies for authentication, analytics, and platform functionality. You can control cookie preferences through your browser settings.
              </p>
              <p className="mt-3">
                A first-party cookie remembers the public page where you arrived and any recognized campaign for seven days.
                We use those categories to measure sign-ins, sandbox calls, and first publishes. Conversion reports exclude
                your email, sign-in link, wallet address, and API configuration.
              </p>
              <p className="mt-3">
                On public pages Google Analytics measures page visits, referring sites, recognized campaigns and tool actions.
                We omit query strings, fragments and calculator inputs from those events. If you continue from the calculator,
                this browser can carry your price into a new draft for 20 minutes. Anyone you share an estimate link with can read its numbers.
              </p>
            </section>

            <section>
              <h2 className="text-2xl font-semibold text-gray-900 mb-4">7. Contact Us</h2>
              <p>
                For privacy-related questions or to exercise your rights, contact us at{" "}
                <a href="/contact" className="text-blue-600 hover:text-blue-700 underline">our contact page</a>.
              </p>
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
