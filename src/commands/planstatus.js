import scheduler from "../services/scheduler.js";
import { buildPayloadFromQuoted } from "../utils/quotedMedia.js";

export default {
  name: 'planstatus',
  description: "Programme la publication d'un statut WhatsApp.",
  usage: '!planstatus <heure> (en réponse à un message)',
  category: "Planification",
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;
    const scheduleInput = args.join(' ');

    const parsed = scheduler.parseSchedule(scheduleInput);
    if (parsed.error) {
      return await sock.sendMessage(remoteJid, { text: `❌ ${parsed.error}\n\nExemples :\n- !planstatus 14:30\n- !planstatus 25/12 09:00\n- !planstatus 25/12/2026 09:00` }, { quoted: msg });
    }

    const built = await buildPayloadFromQuoted(sock, msg);
    if (built.error) {
      return await sock.sendMessage(remoteJid, { text: `❌ ${built.error}` }, { quoted: msg });
    }

    const entry = scheduler.addTask({
      type: 'status',
      ts: parsed.ts,
      label: parsed.label,
      message: built.payload,
    });

    await sock.sendMessage(remoteJid, { text: `✅ Statut programmé pour *${parsed.label}* (tâche #${entry.id}).` }, { quoted: msg });
  }
};
