import scheduler from "../services/scheduler.js";
import { buildPayloadFromQuoted } from "../utils/quotedMedia.js";

export default {
  name: 'planmsg',
  description: "Programme l'envoi d'un message privé à un contact.",
  usage: '!planmsg <heure> <numéro> (en réponse à un message)',
  category: "Planification",
  ownerOnly: true,
  async execute({ sock, msg, args }) {
    const remoteJid = msg.key.remoteJid;

    if (args.length < 2) {
      return await sock.sendMessage(remoteJid, { text: `❌ Usage : !planmsg <heure> <numéro>\nEx: !planmsg 14:30 22900000000` }, { quoted: msg });
    }

    const targetToken = args.pop();
    const scheduleInput = args.join(' ');

    const parsed = scheduler.parseSchedule(scheduleInput);
    if (parsed.error) {
      return await sock.sendMessage(remoteJid, { text: `❌ ${parsed.error}\n\nExemples :\n- !planmsg 14:30 22900000000\n- !planmsg 25/12 09:00 22900000000` }, { quoted: msg });
    }

    const built = await buildPayloadFromQuoted(sock, msg);
    if (built.error) {
      return await sock.sendMessage(remoteJid, { text: `❌ ${built.error}` }, { quoted: msg });
    }

    const cleanTarget = targetToken.includes('@') ? targetToken : (targetToken.replace(/\D/g, '') + '@s.whatsapp.net');

    const entry = scheduler.addTask({
      type: 'message',
      ts: parsed.ts,
      label: parsed.label,
      target: cleanTarget,
      message: built.payload,
    });

    await sock.sendMessage(remoteJid, { text: `✅ Message programmé pour *${parsed.label}* vers ${cleanTarget} (tâche #${entry.id}).` }, { quoted: msg });
  }
};
