import type { IncomingMessage } from 'http';

/**
 * Tek push'ta çok odalı grup rezervasyonu ya da birden fazla rezervasyon
 * gelebilir; gövde URL-kodlu olduğunda daha da büyür.
 */
export const HOTELRUNNER_MAX_BODY_BYTES = 1024 * 1024;

const PUSH_PATH_RE =
  /^\/integrations\/(?:hotelrunner\/push|webhooks\/hotelrunner\/[^/?]+)\/?(?:\?|$)/i;
const FORM_TYPE_RE =
  /^\s*(?:multipart\/form-data|application\/x-www-form-urlencoded)\s*(?:;|$)/i;

/** İstek, HotelRunner push adreslerinden birine gelen bir form gönderimi mi? */
export function isHotelRunnerPushForm(req: IncomingMessage): boolean {
  return (
    PUSH_PATH_RE.test(req.url ?? '') &&
    FORM_TYPE_RE.test(req.headers['content-type'] ?? '')
  );
}
