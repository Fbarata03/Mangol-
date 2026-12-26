import type { ServerMsg } from '@mangole/shared';
import { VOICE_RADIUS } from '@mangole/shared';
import type { NetClient } from './NetClient.ts';
import type { Game } from '../core/Game.ts';
import type { RemotePlayers } from './RemotePlayers.ts';

interface Peer { pc: RTCPeerConnection; audio: HTMLAudioElement; gain: number }

/**
 * Proximity voice chat over WebRTC (peer-to-peer audio). The server relays signalling only
 * between players within hearing range and tells each client who is nearby; volume fades with
 * distance. Mesh P2P is fine for small groups — an SFU is planned for crowded areas.
 *
 * STATUS: implemented, tested for signalling flow; real audio quality depends on network/NAT.
 * Without a STUN/TURN server it works on localhost and LANs. Set VITE_STUN_URL to add one.
 */
export class Voice {
  enabled = false;
  private stream: MediaStream | null = null;
  private peers = new Map<number, Peer>();
  private ice: RTCIceServer[] = import.meta.env.VITE_STUN_URL ? [{ urls: import.meta.env.VITE_STUN_URL as string }] : [];

  constructor(private game: Game, private net: NetClient, private remotes: RemotePlayers) {
    net.events.on('voice-peers', (m: Extract<ServerMsg, { t: 'voice-peers' }>) => this.syncPeers(m.ids));
    net.events.on('rtc', (m: Extract<ServerMsg, { t: 'rtc' }>) => void this.onSignal(m.from, m.data as RtcSignal));
  }

  async toggle() {
    if (this.enabled) { this.stop(); return; }
    if (this.net.status !== 'online') { this.game.hud.toast('A voz só funciona no modo online.', 'info'); return; }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      this.game.hud.toast('Microfone bloqueado ou indisponível.', 'bad');
      return;
    }
    this.enabled = true;
    this.net.send({ t: 'voice', on: true });
    this.game.hud.toast('🎙️ Voz ligada — quem estiver perto (45 m) ouve-te', 'good');
  }

  stop() {
    this.enabled = false;
    this.net.send({ t: 'voice', on: false });
    for (const id of [...this.peers.keys()]) this.close(id);
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.game.hud.toast('🎙️ Voz desligada', 'info');
  }

  private syncPeers(ids: number[]) {
    if (!this.enabled) return;
    for (const id of ids) if (!this.peers.has(id) && this.net.id < id) void this.call(id); // lower id initiates
    for (const id of [...this.peers.keys()]) if (!ids.includes(id)) this.close(id);
  }

  private makePeer(id: number): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.ice });
    const audio = new Audio();
    audio.autoplay = true;
    this.stream?.getTracks().forEach(t => pc.addTrack(t, this.stream!));
    pc.ontrack = e => { audio.srcObject = e.streams[0]; };
    pc.onicecandidate = e => { if (e.candidate) this.net.send({ t: 'rtc', to: id, data: { ice: e.candidate.toJSON() } }); };
    const peer = { pc, audio, gain: 0 };
    this.peers.set(id, peer);
    return peer;
  }

  private async call(id: number) {
    const { pc } = this.makePeer(id);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.net.send({ t: 'rtc', to: id, data: { sdp: pc.localDescription!.toJSON() } });
  }

  private async onSignal(from: number, data: RtcSignal) {
    if (!this.enabled || !data) return;
    let peer = this.peers.get(from);
    try {
      if (data.sdp) {
        if (data.sdp.type === 'offer') {
          peer ??= this.makePeer(from);
          await peer.pc.setRemoteDescription(data.sdp);
          const answer = await peer.pc.createAnswer();
          await peer.pc.setLocalDescription(answer);
          this.net.send({ t: 'rtc', to: from, data: { sdp: peer.pc.localDescription!.toJSON() } });
        } else if (peer) {
          await peer.pc.setRemoteDescription(data.sdp);
        }
      } else if (data.ice && peer) {
        await peer.pc.addIceCandidate(data.ice);
      }
    } catch (e) {
      console.warn('[voice] signalling error', e);
    }
  }

  private close(id: number) {
    const p = this.peers.get(id);
    if (!p) return;
    p.pc.close();
    p.audio.srcObject = null;
    this.peers.delete(id);
  }

  /** Distance-based volume every frame. */
  update() {
    if (this.game.input.wasPressed('KeyV')) void this.toggle();
    if (!this.enabled) return;
    const me = this.game.player.pos;
    for (const [id, p] of this.peers) {
      const pos = this.remotes.positionOf(id);
      const d = pos ? pos.distanceTo(me) : VOICE_RADIUS;
      p.audio.volume = Math.max(0, Math.min(1, 1 - d / VOICE_RADIUS)) * this.game.settings.masterVolume;
    }
  }

  get peerCount() { return this.peers.size; }
}

type RtcSignal = { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit } | null;
