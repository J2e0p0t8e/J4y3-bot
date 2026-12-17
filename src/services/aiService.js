/*
 * aiService.js — wrapper OpenRouter / OpenAI / Gemini pour le chatbot IA
 * intégré à DazBot.
 *
 * Porté depuis dazbot-1/Chat-Bot-Dazi (src/services/openaiService.js) :
 *   - Compatibilité OpenRouter, OpenAI ET Gemini (Gemini expose un endpoint
 *     OpenAI-compatible : /v1beta/openai/chat/completions). Même code pour
 *     les 3 providers, seule la baseURL + l'auth change.
 *   - Historique par conversation en mémoire (Map, bornée par
 *     aiMaxContextMessages).
 *   - Prompt système = personality.json (systemPrompt + description +
 *     examples).
 *   - Pas de Supabase (volontairement retiré : on garde DazBot simple).
 *
 * Dépendances : axios (déjà présent dans package.json).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import axios from 'axios';
import { config } from '../config.js';

const PERSONALITY_PATH = path.resolve(__dirname, 'personality.json');

// Charge personality.json et retourne un objet avec les différents modes
// de personnalité supportés. `default` = PDG standard, `romantic` =
// mode copine (mots doux, ton affectueux). On accepte aussi l'ancienne
// forme ({ personality: {...} }) pour rétro-compatibilité : elle est
// mappée sur `default`.
function loadPersonality() {
    const empty = { systemPrompt: '', description: '', examples: [] };
    try {
        const raw = fs.readFileSync(PERSONALITY_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        const pickMode = (src) => ({
            systemPrompt: src?.systemPrompt || '',
            description: src?.description || '',
            examples: Array.isArray(src?.examples) ? src.examples : [],
        });
        // Forme v2 : { personalities: { default: {...}, romantic: {...} } }
        if (parsed.personalities && typeof parsed.personalities === 'object') {
            const out = {};
            for (const [k, v] of Object.entries(parsed.personalities)) out[k] = pickMode(v);
            if (!out.default) out.default = { ...empty };
            return out;
        }
        // Forme v1 (rétro-compat) : { personality: {...}, romantic: {...}? }
        const modes = { default: pickMode(parsed.personality || parsed) };
        if (parsed.romantic) modes.romantic = pickMode(parsed.romantic);
        return modes;
    } catch (e) {
        return { default: { ...empty } };
    }
}

class AIService {
    // opts.sharedHistory : Map partagée entre instances (permet de conserver
    // le contexte conversationnel quand on bascule sur un provider de fallback).
    constructor(config, opts = {}) {
        this.config = config;
        this._sharedHistory = opts.sharedHistory || null;
        // Défaut = 'gemini' pour rester cohérent avec envKeyForProvider() côté
        // index.js (message d'erreur qui dit "ajoute GEMINI_API_KEY"). Avant
        // c'était 'openrouter' → incohérence signalée par Devin Review.
        const provider = (config.aiProvider || 'gemini').toLowerCase();

        if (provider === 'gemini') {
            const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
            if (!apiKey) {
                throw new Error('GEMINI_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            // Gemini expose un endpoint compatible OpenAI : même schema
            // /chat/completions, donc on réutilise le même code que pour
            // OpenRouter / OpenAI.
            this.baseURL = process.env.GEMINI_BASE_URL
                || 'https://generativelanguage.googleapis.com/v1beta/openai';
            this.extraHeaders = {};
            this.provider = 'gemini';
        } else if (provider === 'groq') {
            const apiKey = process.env.GROQ_API_KEY;
            if (!apiKey) {
                throw new Error('GROQ_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            // Groq expose un endpoint OpenAI-compat : /openai/v1/chat/completions
            this.baseURL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
            this.extraHeaders = {};
            this.provider = 'groq';
        } else if (provider === 'cerebras') {
            const apiKey = process.env.CEREBRAS_API_KEY;
            if (!apiKey) {
                throw new Error('CEREBRAS_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            // Cerebras expose un endpoint OpenAI-compat : /v1/chat/completions
            this.baseURL = process.env.CEREBRAS_BASE_URL || 'https://api.cerebras.ai/v1';
            this.extraHeaders = {};
            this.provider = 'cerebras';
        } else if (provider === 'nvidia') {
            const apiKey = process.env.NVIDIA_API_KEY;
            if (!apiKey) {
                throw new Error('NVIDIA_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            // NVIDIA NIM expose un endpoint OpenAI-compat : /v1/chat/completions
            this.baseURL = process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1';
            this.extraHeaders = {};
            this.provider = 'nvidia';
        } else if (provider === 'openrouter') {
            const apiKey = process.env.OPENROUTER_API_KEY;
            if (!apiKey) {
                throw new Error('OPENROUTER_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            this.baseURL = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
            this.extraHeaders = {
                'HTTP-Referer': process.env.OPENROUTER_HTTP_REFERER || 'https://github.com/dazbot-1/DazBot',
                'X-Title': process.env.OPENROUTER_X_TITLE || config.botName || 'bot PDG',
            };
            this.provider = 'openrouter';
        } else {
            const apiKey = process.env.OPENAI_API_KEY;
            if (!apiKey) {
                throw new Error('OPENAI_API_KEY manquante dans l\'environnement.');
            }
            this.apiKey = apiKey;
            this.baseURL = 'https://api.openai.com/v1';
            this.extraHeaders = {};
            const project = process.env.OPENAI_PROJECT_ID;
            const organization = process.env.OPENAI_ORG_ID;
            if (project) this.extraHeaders['OpenAI-Project'] = project;
            if (organization) this.extraHeaders['OpenAI-Organization'] = organization;
            this.provider = 'openai';
        }

        // Historique par conversation : Map<conversationId, [{role, content}]>
        // Si un `sharedHistory` a été fourni par le host, on l'utilise pour que
        // tous les providers d'un pool voient le même contexte → la bascule de
        // fallback ne casse pas la continuité conversationnelle.
        this.history = this._sharedHistory || new Map();
        this.personality = loadPersonality();
    }

    reloadPersonality() {
        this.personality = loadPersonality();
    }

    // `mode` : 'default' (PDG standard) ou 'romantic' (copine, mots doux).
    // Fallback automatique sur 'default' si un mode demandé n'est pas défini
    // dans personality.json — comme ça un personality.json simple qui ne
    // contient que la section standard ne casse rien.
    _buildSystemMessages(mode) {
        const requested = mode && this.personality[mode] ? mode : 'default';
        const p = this.personality[requested] || { systemPrompt: '', description: '', examples: [] };
        const { systemPrompt, description, examples } = p;
        const exampleLines = (examples || []).map(
            (ex) => `Utilisateur: "${ex.user}" → Toi: "${ex.assistant}"`,
        );
        const content = [
            systemPrompt,
            '',
            description,
            '',
            'Exemples de style :',
            exampleLines.join('\n'),
        ].join('\n');
        return [{ role: 'system', content }];
    }

    _currentModel() {
        if (this.config.aiModel) return this.config.aiModel;
        if (this.provider === 'gemini') return 'gemini-2.5-flash-lite';
        if (this.provider === 'groq') return 'llama-3.3-70b-versatile';
        if (this.provider === 'cerebras') return 'llama3.1-8b'; // dispo sur free tier (vérifié via /v1/models)
        if (this.provider === 'nvidia') return process.env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b';
        if (this.provider === 'openrouter') return 'openai/gpt-4o-mini';
        return 'gpt-4o-mini';
    }

    // opts.mode : personnalité à utiliser ('default' | 'romantic'). Par défaut
    // 'default'. Le mode n'influence que le prompt système ; l'historique
    // conversationnel reste partagé, donc si tu changes un contact de mode,
    // le nouveau ton prend effet tout de suite sans perdre le contexte.
    async generateReply(conversationId, incomingMessage, opts = {}) {
        const mode = opts.mode || 'default';
        const maxContextMessages = Number(this.config.aiMaxContextMessages || 10);

        let history = [...(this.history.get(conversationId) || [])];
        history.push({ role: 'user', content: incomingMessage });

        const maxEntries = maxContextMessages * 2;
        if (history.length > maxEntries) history = history.slice(-maxEntries);

        const messages = [...this._buildSystemMessages(mode), ...history];

        // Registre des providers compatibles OpenAI (endpoint, clé, modèle,
        // en-têtes). La baseURL est suffixée de /chat/completions.
        const REGISTRY = {
            gemini: {
                url: (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai') + '/chat/completions',
                key: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
                model: 'gemini-2.5-flash-lite',
                headers: {},
            },
            groq: {
                url: (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1') + '/chat/completions',
                key: process.env.GROQ_API_KEY,
                model: 'llama-3.3-70b-versatile',
                headers: {},
            },
            cerebras: {
                url: (process.env.CEREBRAS_BASE_URL || 'https://api.cerebras.ai/v1') + '/chat/completions',
                key: process.env.CEREBRAS_API_KEY,
                model: 'llama3.1-8b',
                headers: {},
            },
            nvidia: {
                url: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1') + '/chat/completions',
                key: process.env.NVIDIA_API_KEY,
                model: process.env.NVIDIA_MODEL || 'qwen/qwen4-35b-a3b',
                headers: {},
            },
            openrouter: {
                url: (process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1') + '/chat/completions',
                key: process.env.OPENROUTER_API_KEY,
                model: 'deepseek/deepseek-chat',
                headers: {
                    'HTTP-Referer': process.env.OPENROUTER_HTTP_REFERER || 'https://github.com/J4y3',
                    'X-Title': process.env.OPENROUTER_X_TITLE || this.config.botName || 'J4y3-Bot',
                },
            },
            // AgentRouter est un service DISTINCT d'OpenRouter : il a son propre
            // endpoint. Avant, il était routé (à tort) vers openrouter.ai avec la
            // clé AgentRouter → 401 garanti. Ajuste AGENTROUTER_BASE_URL dans .env
            // si ton fournisseur utilise une autre URL.
            agentrouter: {
                url: (process.env.AGENTROUTER_BASE_URL || 'https://agentrouter.org/v1') + '/chat/completions',
                key: process.env.AGENTROUTER_API_KEY,
                model: process.env.AGENTROUTER_MODEL || 'deepseek/deepseek-chat',
                headers: {},
            },
            openai: {
                url: 'https://api.openai.com/v1/chat/completions',
                key: process.env.OPENAI_API_KEY,
                model: 'gpt-4o-mini',
                headers: {},
            },
        };

        // Le provider CONFIGURÉ (config.aiProvider, résolu dans le constructeur)
        // passe en PREMIER et respecte config.aiModel. On ajoute ensuite la chaîne
        // de secours, sans doublon ni clé absente. Avant, generateReply ignorait
        // config.aiProvider et forçait toujours groq→openrouter→openrouter :
        // gemini/cerebras/openai étaient morts malgré leur configuration.
        const order = [this.provider, 'groq', 'nvidia', 'openrouter', 'agentrouter'];
        const seen = new Set();
        const providersList = [];
        for (const name of order) {
            if (!name || seen.has(name)) continue;
            seen.add(name);
            const entry = REGISTRY[name];
            if (!entry || !entry.key) continue;
            const model = (name === this.provider && this.config.aiModel) ? this.config.aiModel : entry.model;
            providersList.push({ name, url: entry.url, key: entry.key, model, headers: entry.headers || {} });
        }

        if (providersList.length === 0) {
            throw new Error('Aucun provider IA utilisable : vérifie les clés API dans .env.');
        }

        let lastErr = null;

        for (const provider of providersList) {
            try {
                const body = {
                    model: provider.model,
                    messages,
                    temperature: 0.8,
                    max_tokens: 300,
                };

                if (provider.name.includes('router')) {
                    body.presence_penalty = 0.3;
                    body.frequency_penalty = 0.3;
                }

                const resp = await axios.post(provider.url, body, {
                    headers: {
                        Authorization: `Bearer ${provider.key}`,
                        'Content-Type': 'application/json',
                        ...(provider.headers || {}),
                    },
                    timeout: 25000,
                });

                const reply = resp?.data?.choices?.[0]?.message?.content?.trim();
                if (!reply) throw new Error(`Réponse IA vide avec ${provider.name}.`);

                history.push({ role: 'assistant', content: reply });
                this.history.set(conversationId, history);
                
                // Mettre à jour le provider actif pour les stats
                this.provider = provider.name; 
                return reply;
            } catch (err) {
                lastErr = err;
                console.warn(`[AI] Échec avec le provider ${provider.name}, passage au suivant. Erreur: ${err.message}`);
                continue; // Passe au provider suivant
            }
        }

        const detail = lastErr?.response?.data?.error?.message || lastErr?.message;
        console.error('[AI] Tous les providers ont échoué. Dernière erreur:', detail);
        throw new Error(detail || 'AI request failed on all providers');
    }

    clearHistory(conversationId) {
        if (conversationId) {
            this.history.delete(conversationId);
        } else {
            this.history.clear();
        }
    }

    // Supprime toutes les entrées d'historique dont la clé commence par le
    // préfixe donné. Utile pour les groupes : l'historique y est stocké sous
    // `${groupJid}:${participantJid}` — un simple `clearHistory(groupJid)` ne
    // matcherait aucune clé. `clearHistoryByPrefix(groupJid + ':')` (ou juste
    // `groupJid`) efface tous les threads du groupe d'un coup.
    clearHistoryByPrefix(prefix) {
        if (!prefix) return 0;
        let count = 0;
        for (const key of this.history.keys()) {
            if (key === prefix || key.startsWith(prefix + ':')) {
                this.history.delete(key);
                count++;
            }
        }
        return count;
    }

    getStats() {
        const totalMessages = Array.from(this.history.values()).reduce(
            (acc, h) => acc + h.length,
            0,
        );
        return {
            provider: this.provider,
            model: this._currentModel(),
            activeConversations: this.history.size,
            totalMessages,
        };
    }
}

export default AIService;
