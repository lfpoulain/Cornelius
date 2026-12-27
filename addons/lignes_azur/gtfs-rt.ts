/** Décodeur Protobuf minimal pour GTFS-RT `FeedMessage` -> `TripUpdate` (sans dépendance). */
export interface GtfsRtStopUpdate {
  stopId: string;
  departureTime?: number;
  departureDelay?: number;
}

export interface GtfsRtTripUpdate {
  tripId: string;
  routeId?: string;
  stops: GtfsRtStopUpdate[];
}

class Reader {
  pos = 0;
  constructor(private readonly buf: Uint8Array) {}
  eof() {
    return this.pos >= this.buf.length;
  }
  varint(): number {
    let result = 0;
    let shift = 0;
    while (this.pos < this.buf.length) {
      const byte = this.buf[this.pos++]!;
      result += (byte & 0x7f) * 2 ** shift;
      if ((byte & 0x80) === 0) break;
      shift += 7;
    }
    return result;
  }
  signedVarint(): number {
    const u = this.varint();
    return u > 0x7fffffff ? u - 0x100000000 : u;
  }
  bytes(): Uint8Array {
    const len = this.varint();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }
  str(): string {
    return new TextDecoder().decode(this.bytes());
  }
  skip(wire: number) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) {
      const len = this.varint();
      this.pos += len;
    } else if (wire === 5) this.pos += 4;
    else throw new Error(`Wire type inconnu: ${wire}`);
  }
}

function parseStopTimeEvent(buf: Uint8Array): { delay?: number; time?: number } {
  const r = new Reader(buf);
  const out: { delay?: number; time?: number } = {};
  while (!r.eof()) {
    const tag = r.varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 0) out.delay = r.signedVarint();
    else if (field === 2 && wire === 0) out.time = r.varint();
    else r.skip(wire);
  }
  return out;
}

function parseStopTimeUpdate(buf: Uint8Array): GtfsRtStopUpdate {
  const r = new Reader(buf);
  const out: GtfsRtStopUpdate = { stopId: '' };
  while (!r.eof()) {
    const tag = r.varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 4 && wire === 2) out.stopId = r.str();
    else if (field === 3 && wire === 2) {
      const ev = parseStopTimeEvent(r.bytes());
      if (ev.time !== undefined) out.departureTime = ev.time;
      if (ev.delay !== undefined) out.departureDelay = ev.delay;
    } else if (field === 2 && wire === 2 && out.departureTime === undefined) {
      const ev = parseStopTimeEvent(r.bytes());
      if (ev.time !== undefined) out.departureTime = ev.time;
      if (ev.delay !== undefined) out.departureDelay = ev.delay;
    } else r.skip(wire);
  }
  return out;
}

function parseTripDescriptor(buf: Uint8Array): { tripId: string; routeId?: string } {
  const r = new Reader(buf);
  let tripId = '';
  let routeId: string | undefined;
  while (!r.eof()) {
    const tag = r.varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) tripId = r.str();
    else if (field === 5 && wire === 2) routeId = r.str();
    else r.skip(wire);
  }
  return { tripId, routeId };
}

function parseTripUpdate(buf: Uint8Array): GtfsRtTripUpdate {
  const r = new Reader(buf);
  let tripId = '';
  let routeId: string | undefined;
  const stops: GtfsRtStopUpdate[] = [];
  while (!r.eof()) {
    const tag = r.varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) {
      const t = parseTripDescriptor(r.bytes());
      tripId = t.tripId;
      routeId = t.routeId;
    } else if (field === 2 && wire === 2) {
      stops.push(parseStopTimeUpdate(r.bytes()));
    } else r.skip(wire);
  }
  return { tripId, routeId, stops };
}

export function decodeGtfsRtTripUpdates(buf: Uint8Array): GtfsRtTripUpdate[] {
  const r = new Reader(buf);
  const updates: GtfsRtTripUpdate[] = [];
  while (!r.eof()) {
    const tag = r.varint();
    const field = tag >>> 3;
    const wire = tag & 7;
    if (field === 2 && wire === 2) {
      const er = new Reader(r.bytes());
      while (!er.eof()) {
        const etag = er.varint();
        const efield = etag >>> 3;
        const ewire = etag & 7;
        if (efield === 3 && ewire === 2) updates.push(parseTripUpdate(er.bytes()));
        else er.skip(ewire);
      }
    } else {
      r.skip(wire);
    }
  }
  return updates;
}
