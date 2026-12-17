import { createHash } from 'node:crypto';
import { log } from '../utils/logger.js';

/**
 * Service de stockage Cloudinary (port Node du CloudinaryService.php de goreparr-v2).
 * Zero dependance : utilise fetch + FormData + crypto natifs (Node 18+).
 *
 * Variables .env : CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET,
 * CLOUDINARY_FOLDER (defaut j4y3-bot). Ou un seul CLOUDINARY_URL=cloudinary://KEY:SECRET@CLOUD.
 */

function parseCloudinaryUrl(raw) {
    // cloudinary://API_KEY:API_SECRET@CLOUD_NAME
    try {
        const m = String(raw).match(/^cloudinary:\/\/([^:]+):([^@]+)@(.+)$/);
        if (!m) return {};
        return { apiKey: m[1], apiSecret: m[2], cloudName: m[3] };
    } catch {
        return {};
    }
}

export function credentials() {
    let cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    let apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
    let apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
    const folder = (process.env.CLOUDINARY_FOLDER || 'j4y3-bot').trim().replace(/^\/+|\/+$/g, '');

    const rawUrl = (process.env.CLOUDINARY_URL || '').trim();
    if (rawUrl && (!cloudName || !apiKey || !apiSecret)) {
        const parts = parseCloudinaryUrl(rawUrl);
        cloudName = cloudName || parts.cloudName || '';
        apiKey = apiKey || parts.apiKey || '';
        apiSecret = apiSecret || parts.apiSecret || '';
    }

    return { cloudName, apiKey, apiSecret, folder };
}

export function isConfigured() {
    const c = credentials();
    return Boolean(c.cloudName && c.apiKey && c.apiSecret);
}

/**
 * Upload un buffer binaire vers Cloudinary (upload signe, resource_type auto).
 * @param {Buffer|Uint8Array} binary
 * @param {string} filename
 * @param {string|null} subfolder  sous-dossier optionnel sous le dossier racine
 * @returns {Promise<{ok:boolean,url:?string,publicId:?string,resourceType:?string,error:?string}>}
 */
export async function uploadBinary(binary, filename, subfolder = null) {
    if (!isConfigured()) {
        return { ok: false, url: null, publicId: null, resourceType: null, error: 'Cloudinary non configure.' };
    }

    const c = credentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = [c.folder, subfolder ? String(subfolder).replace(/^\/+|\/+$/g, '') : null]
        .filter(Boolean)
        .join('/');

    // Params a signer, tries par cle (ordre alphabetique : folder < timestamp)
    const paramsToSign = { timestamp };
    if (folder) paramsToSign.folder = folder;
    const signatureBase = Object.keys(paramsToSign)
        .sort()
        .map((k) => `${k}=${paramsToSign[k]}`)
        .join('&') + c.apiSecret;
    const signature = createHash('sha1').update(signatureBase).digest('hex');

    const endpoint = `https://api.cloudinary.com/v1_1/${c.cloudName}/auto/upload`;

    try {
        const form = new FormData();
        form.append('file', new Blob([binary]), filename);
        form.append('api_key', c.apiKey);
        form.append('timestamp', String(timestamp));
        form.append('signature', signature);
        if (folder) form.append('folder', folder);

        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 45000);
        let res;
        try {
            res = await fetch(endpoint, { method: 'POST', body: form, signal: ctrl.signal });
        } finally {
            clearTimeout(to);
        }

        const json = await res.json().catch(() => ({}));

        if (!res.ok) {
            const err = json?.error?.message || `HTTP ${res.status}`;
            log.warn?.(`[Cloudinary] Upload echoue: ${err}`);
            return { ok: false, url: null, publicId: null, resourceType: null, error: err };
        }

        return {
            ok: true,
            url: json.secure_url || json.url || '',
            publicId: json.public_id || '',
            resourceType: json.resource_type || 'image',
            error: null,
        };
    } catch (e) {
        log.warn?.(`[Cloudinary] Exception upload: ${e.message}`);
        return { ok: false, url: null, publicId: null, resourceType: null, error: e.message };
    }
}

/**
 * Supprime un asset Cloudinary par son public_id.
 * @param {string} publicId
 * @param {string} resourceType  image | video | raw
 * @returns {Promise<boolean>}
 */
export async function deleteAsset(publicId, resourceType = 'image') {
    if (!publicId || !isConfigured()) return false;

    const c = credentials();
    const timestamp = Math.floor(Date.now() / 1000);
    const type = ['image', 'video', 'raw'].includes(resourceType) ? resourceType : 'image';
    const signature = createHash('sha1')
        .update(`public_id=${publicId}&timestamp=${timestamp}${c.apiSecret}`)
        .digest('hex');

    try {
        const form = new FormData();
        form.append('public_id', publicId);
        form.append('api_key', c.apiKey);
        form.append('timestamp', String(timestamp));
        form.append('signature', signature);

        const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloudName}/${type}/destroy`, {
            method: 'POST',
            body: form,
        });
        return res.ok;
    } catch (e) {
        log.warn?.(`[Cloudinary] Suppression ignoree: ${e.message}`);
        return false;
    }
}

export default { credentials, isConfigured, uploadBinary, deleteAsset };
