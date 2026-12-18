/**
 * Çekirdek API ile paylaşılır (panel 'Oteller' bölümü de aynı kuralları
 * kullanır); Nest derlemesi yalnız src/ altını derlediği için asıl dosya
 * src/platform-admin/core/ altındadır. Script'ler ve spec'ler buradan alır.
 */
export * from '../src/platform-admin/core/create-hotelrunner-code.core';
