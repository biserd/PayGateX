import { PublicHeader } from "@/components/public-header";
import { useParams, Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Footer } from "@/components/Footer";
import { docsData } from "@/docs/docsData";
import nextSteps from "@/docs/next-steps.json";
import { DocsSidebar } from "@/components/DocsSidebar";
import { useSEO } from "@/hooks/use-seo";

// Helper function to find a specific documentation page
function findDocPage(sectionSlug: string, pageSlug?: string) {
  const section = docsData.find(s => s.slug === sectionSlug);
  if (!section) return null;
  
  if (!pageSlug) {
    return { section, page: section.pages[0] };
  }
  
  const page = section.pages.find(p => p.slug === pageSlug);
  if (!page) return null;
  
  return { section, page };
}

// Markdown content renderer
function MarkdownContent({ content }: { content: string }) {
  const renderContent = (text: string) => {
    const lines = text.split('\n').filter(line => line.trim());
    
    return lines.map((line, index) => {
      const trimmed = line.trim();
      
      // Skip empty lines
      if (!trimmed) return null;
      
      // Headers
      if (trimmed.startsWith('### ')) {
        const headerText = trimmed.slice(4);
        return (
          <h3 key={index} className="text-xl font-semibold text-gray-900 mt-8 mb-4 first:mt-0">
            {headerText}
          </h3>
        );
      }
      
      if (trimmed.startsWith('## ')) {
        const headerText = trimmed.slice(3);
        return (
          <h2 key={index} className="text-2xl font-bold text-gray-900 mt-10 mb-6 first:mt-0">
            {headerText}
          </h2>
        );
      }
      
      if (trimmed.startsWith('# ')) {
        const headerText = trimmed.slice(2);
        return (
          <h1 key={index} className="text-3xl font-bold text-gray-900 mt-12 mb-8 first:mt-0">
            {headerText}
          </h1>
        );
      }
      
      // Code blocks
      if (trimmed.startsWith('```')) {
        const codeContent = lines.slice(index + 1).join('\n').split('```')[0];
        const language = trimmed.slice(3) || 'text';
        return (
          <div key={index} className="my-6">
            <pre className="bg-gray-900 border border-gray-200 rounded-lg p-4 overflow-x-auto">
              <code className={`language-${language} text-sm text-green-400`}>
                {codeContent}
              </code>
            </pre>
          </div>
        );
      }
      
      // Skip lines that are part of code blocks
      if (lines[index - 1]?.includes('```') && !trimmed.includes('```')) {
        return null;
      }
      
      // Blockquotes
      if (trimmed.startsWith('> ')) {
        const quoteText = trimmed.slice(2);
        return (
          <blockquote key={index} className="border-l-4 border-blue-500 pl-6 py-3 my-6 bg-blue-50 rounded-r-lg italic text-gray-700">
            {quoteText}
          </blockquote>
        );
      }
      
      // Lists
      if (trimmed.match(/^[\d]+\.\s/)) {
        const listText = trimmed.replace(/^[\d]+\.\s/, '');
        return (
          <li key={index} className="mb-2 text-gray-600 ml-6">
            {listText}
          </li>
        );
      }
      
      if (trimmed.startsWith('- ')) {
        const listText = trimmed.slice(2);
        return (
          <li key={index} className="mb-2 text-gray-600 ml-6 list-disc">
            {listText}
          </li>
        );
      }
      
      // Bold text, code inline, and links
      let processedText = trimmed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      processedText = processedText.replace(/`([^`]+)`/g, '<code class="bg-gray-100 px-2 py-1 rounded text-sm font-mono text-gray-900 border border-gray-200">$1</code>');
      processedText = processedText.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="text-blue-600 hover:text-blue-700 transition-colors underline">$1</a>');

      // Regular paragraph
      return (
        <p 
          key={index} 
          className="mb-4 text-gray-600 leading-relaxed"
          dangerouslySetInnerHTML={{ __html: processedText }}
        />
      );
    }).filter(Boolean);
  };

  return <div className="prose-custom max-w-none">{renderContent(content)}</div>;
}

// Homepage component when no specific page is selected
function DocsHomepage() {
  return (
    <div className="py-12">
      <h1 className="text-4xl font-bold text-gray-900 mb-6">
        PayGate402 documentation
      </h1>
      <p className="text-xl text-gray-600 mb-12">
        Publish paid API operations and connect to them over HTTP or MCP.
      </p>
      
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {docsData.map((section) => (
          <div key={section.slug} className="bg-white border border-gray-200 shadow-sm rounded-lg p-6 hover:shadow-md transition-shadow">
            <h3 className="text-lg font-semibold text-gray-900 mb-3">{section.title}</h3>
            <p className="text-gray-600 text-sm mb-4">{section.description}</p>
            <div className="space-y-2">
              {section.pages.map((page) => (
                <Button
                  key={page.slug}
                  asChild
                  variant="ghost"
                  className="w-full justify-start p-2 text-left text-sm text-gray-600 hover:bg-gray-50 hover:text-gray-900"
                >
                  <Link href={`/docs/${section.slug}/${page.slug}`}>
                    {page.title}
                  </Link>
                </Button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Main Documentation Page
export default function DocsPage() {
  const params = useParams();
  const [location] = useLocation();
  
  const sectionSlug = params.section;
  const pageSlug = params.page;

  // Find the current page
  const result = sectionSlug ? findDocPage(sectionSlug, pageSlug) : null;
  
  // Set page-specific SEO
  const seoTitle = result ? result.page.title : 'Documentation';
  const seoDescription = result 
    ? (result.page.seoDescription || result.page.summary)
    : 'Learn how to publish the API you already run as a paid x402 endpoint and MCP tool, automate setup, and make a test payment.';
  const seoPath = result 
    ? `/docs/${result.section.slug}/${result.page.slug}`
    : '/docs';
  
  useSEO({
    title: seoTitle,
    description: seoDescription,
    path: seoPath,
    keywords: 'x402 documentation, API monetization guide, blockchain payments, integration guide, PayGate tutorial, x402 protocol implementation'
  });
  
  // Common layout wrapper
  const LayoutWrapper = ({ children }: { children: React.ReactNode }) => {
    
    return (
      <div className="min-h-screen bg-white text-gray-900">
        <PublicHeader />

        <div className="relative flex">
          <DocsSidebar currentPath={location} />
          <main className="min-w-0 flex-1 px-5 py-8 sm:px-8">
            <div className="max-w-4xl mx-auto">
              {children}
            </div>
          </main>
        </div>

        <Footer />
      </div>
    );
  };
  
  if (!sectionSlug) {
    return (
      <LayoutWrapper>
        <DocsHomepage />
      </LayoutWrapper>
    );
  }

  // Page not found
  if (!result) {
    return (
      <LayoutWrapper>
        <div className="text-center py-12">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">
            Page Not Found
          </h1>
          <p className="text-gray-600 mb-6">
            The documentation page you're looking for doesn't exist.
          </p>
          <Button asChild data-testid="back-to-docs" className="bg-blue-600 hover:bg-blue-700">
            <Link href="/docs">
              Back to Documentation
            </Link>
          </Button>
        </div>
      </LayoutWrapper>
    );
  }

  const { section, page } = result;
  const next = (nextSteps as Record<string, { href: string; label: string }>)[seoPath];

  // Show specific documentation page
  return (
    <LayoutWrapper>
      <div data-testid="docs-page">
        {/* Breadcrumb */}
        <div className="flex items-center space-x-2 text-sm text-gray-500 mb-6" data-testid="docs-breadcrumb">
          <Link href="/docs" className="hover:text-blue-600 transition-colors">
            Docs
          </Link>
          <span>/</span>
          <Link 
            href={`/docs/${section.slug}`}
            className="hover:text-blue-600 transition-colors"
          >
            {section.title}
          </Link>
          <span>/</span>
          <span className="text-gray-900 font-medium">{page.title}</span>
        </div>

        {/* Page Header */}
        <div className="mb-8">
          <Badge variant="secondary" className="mb-3 bg-blue-100 text-blue-700 border-0" data-testid="section-badge">
            {section.title}
          </Badge>
          <h1 className="text-4xl font-bold text-gray-900 mb-4" data-testid="page-title">
            {page.title}
          </h1>
          <p className="text-xl text-gray-600" data-testid="page-summary">
            {page.summary}
          </p>
        </div>

        <Separator className="mb-8 bg-gray-200" />

        {/* Content */}
        <div className="prose-custom max-w-none" data-testid="page-content">
          {typeof page.content === "string" ? <MarkdownContent content={page.content} /> : page.content}
        </div>

        {next && <nav aria-label="Next step" className="mt-8 border-t border-gray-200 pt-5">
          <a data-growth-link href={next.href} className="inline-flex min-h-11 items-center gap-2 rounded text-base font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
            {next.label}<span aria-hidden="true">→</span>
          </a>
        </nav>}
      </div>
    </LayoutWrapper>
  );
}
