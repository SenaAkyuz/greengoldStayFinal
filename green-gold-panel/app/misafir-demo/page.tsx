import { localizedRedirect } from '@/lib/i18n/server';
export default async function LegacyGuestPreviewPage() {
  await localizedRedirect('/misafir-onizleme');
}
