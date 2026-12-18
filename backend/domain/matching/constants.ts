export const letters =
  "a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya".split(
    " ",
  );
export const tags = [
  /cover|kaver|tribute/,
  /karaoke|minusovka/,
  /slowed|slow version|zamedlenn\w*/,
  /sped up|speed up|nightcore|uskorenn\w*/,
  /live|kontsert\w*|concert|layv|zhivoy/,
  /remix|remiks|mix|mixed|mashup|bootleg/,
  /remaster(?:ed)?|remastering/,
  /acoustic|akustika|akustichesk\w*/,
  /instrumental/,
  /demo/,
  /radio edit|extended|edit/,
  /reverb/,
  /clean|censored/,
  /re recorded|taylor s version|taylors version/,
];
export const SCORE = {
  minimum: 50,
  automatic: 91,
  gap: 5,
  maxDelta: 12,
} as const;
