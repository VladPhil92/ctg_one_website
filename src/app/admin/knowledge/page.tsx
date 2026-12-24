import type { Metadata } from 'next';
import { AdminPageHeader } from '@/components/admin/AdminPageUi';
import { Container } from '@/components/ui';
import { KnowledgeIngestForm } from '@/components/knowledge/KnowledgeIngestForm';

export const metadata: Metadata = {
  title: 'CTG Knowledge Admin',
  robots: { index: false, follow: false },
};

export default function KnowledgeAdminPage() {
  return (
    <section aria-labelledby="knowledge-admin-title" className="py-4 sm:py-8">
      <Container>
        <AdminPageHeader titleId="knowledge-admin-title" href="/admin/knowledge" title="Curate the knowledge corpus." description="Ingest only approved, low-risk internal material in v0.1. Sensitive financial, legal, identity, health, or personal data requires a separate access model before ingestion." />
        <KnowledgeIngestForm />
      </Container>
    </section>
  );
}
