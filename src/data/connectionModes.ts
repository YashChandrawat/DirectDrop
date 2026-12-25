import type { ConnectionMode } from '../types';

export interface ConnectionModeDefinition {
  id: ConnectionMode;
  title: string;
  shortTitle: string;
  summary: string;
  internetLabel: string;
  internetRequired: boolean;
  mechanism: string;
  steps: string[];
  caveat: string;
}

export const CONNECTION_MODES: ConnectionModeDefinition[] = [
  {
    id: 'local_wifi',
    title: 'Local Wi-Fi',
    shortTitle: 'Local Wi-Fi',
    summary: 'Exchange WebRTC offer and answer directly via QR code or copy-paste. Traffic stays strictly on your LAN.',
    internetLabel: 'No internet required',
    internetRequired: false,
    mechanism: 'Direct LAN WebRTC (no STUN/TURN)',
    steps: [
      'Connect both devices to the same Wi-Fi network.',
      'Start a local session on the sender and copy or scan the Offer JSON.',
      'Generate the Answer JSON on the receiver and paste it back to link directly.',
    ],
    caveat: 'Browsers cannot run mDNS LAN discovery natively, so DirectDrop uses explicit QR/JSON SDP exchange.',
  },
  {
    id: 'mobile_hotspot',
    title: 'Mobile Hotspot',
    shortTitle: 'Hotspot',
    summary: 'Transfer directly over a phone-hosted hotspot without using mobile data or external signaling.',
    internetLabel: 'No internet required',
    internetRequired: false,
    mechanism: 'Offline hotspot WebRTC (no STUN/TURN)',
    steps: [
      'Enable a mobile hotspot on one device and join it from the second device.',
      'Choose Create Offer on the host device and share the generated JSON bundle.',
      'Paste the receiver Answer bundle to establish an encrypted peer tunnel.',
    ],
    caveat: 'Some phone OS power-saving modes isolate hotspot clients. Keep both screens awake during transfer.',
  },
  {
    id: 'remote',
    title: 'Remote Transfer',
    shortTitle: 'Remote',
    summary: 'Pair across different networks using a 6-digit code and ephemeral WebSocket signaling.',
    internetLabel: 'Internet required',
    internetRequired: true,
    mechanism: 'WebRTC + WS Signaling + STUN / optional TURN',
    steps: [
      'Create a Remote session to get a temporary 6-digit pairing code and QR code.',
      'Enter the code on the second device to authenticate with the signaling server.',
      'Verify matching encryption fingerprints before sending files directly peer-to-peer.',
    ],
    caveat: 'Restrictive symmetric NATs or corporate firewalls require a configured coturn TURN relay.',
  },
];

export function getConnectionModeDefinition(mode: ConnectionMode): ConnectionModeDefinition {
  return CONNECTION_MODES.find((m) => m.id === mode) ?? CONNECTION_MODES[2];
}
