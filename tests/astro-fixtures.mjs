// Fixed, neutral astronomy test fixtures: public landmark sites and fixed instants.
// None is anyone's home location. Instants are ISO 8601 with an explicit Z.

export const SITES = Object.freeze({
  // Royal Observatory Greenwich, London.
  greenwich: Object.freeze({ latitude: 51.4779, longitude: -0.0015, elevationMeters: 46, timeZone: 'Europe/London' }),
  // Sydney Observatory, Observatory Hill.
  sydney: Object.freeze({ latitude: -33.8597, longitude: 151.2049, elevationMeters: 43, timeZone: 'Australia/Sydney' }),
  // Toronto city centre (a public landmark, used for North American DST).
  toronto: Object.freeze({ latitude: 43.6532, longitude: -79.3832, elevationMeters: 76, timeZone: 'America/Toronto' }),
  // Tromsø, Norway: 69.6° N, inside the Arctic Circle.
  tromso: Object.freeze({ latitude: 69.6492, longitude: 18.9553, elevationMeters: 0, timeZone: 'Europe/Oslo' }),
});

export const at = (iso) => new Date(iso);

export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
