import type { ReactNode } from "react";
import { sellerDocs } from "./sellerDocs";

export interface DocPage {
  slug: string;
  title: string;
  summary: string;
  content: ReactNode;
  seoDescription?: string;
}

export interface DocSection {
  title: string;
  slug: string;
  description: string;
  pages: DocPage[];
}

export const docsData: DocSection[] = [sellerDocs];

export function findDocPage(sectionSlug: string, pageSlug?: string): { section: DocSection; page: DocPage } | null {
  const section = docsData.find(s => s.slug === sectionSlug);
  if (!section) return null;
  
  if (!pageSlug) {
    // Return first page of section
    const page = section.pages[0];
    return page ? { section, page } : null;
  }
  
  const page = section.pages.find(p => p.slug === pageSlug);
  return page ? { section, page } : null;
}

export function getAllDocPages(): Array<{ section: DocSection; page: DocPage }> {
  return docsData.flatMap(section => 
    section.pages.map(page => ({ section, page }))
  );
}
