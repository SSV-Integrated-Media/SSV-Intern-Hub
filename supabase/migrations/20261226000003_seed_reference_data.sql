-- =============================================================================
-- SSV Intern Hub — Migration 0003: Idempotent Reference Data (Departments)
-- =============================================================================

INSERT INTO public.departments (name, slug, description, is_active)
VALUES
  ('Software Engineering', 'software-engineering', 'Frontend, backend, full-stack, mobile, and DevOps tracks.', true),
  ('Product Design', 'product-design', 'UI/UX design, design systems, prototyping, and user research.', true),
  ('Data & AI', 'data-ai', 'Data analytics, machine learning, and automation engineering.', true),
  ('Marketing & Growth', 'marketing-growth', 'Content, SEO, social media, and campaign operations.', true),
  ('Operations & HR', 'operations-hr', 'People operations, coordination, and program administration.', true)
ON CONFLICT (slug) DO NOTHING;
