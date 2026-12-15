const plots = {
  practice: {
    label: 'Two takes against the same target',
    description: 'In this illustration, Take 1 starts flat and rises toward the target. Take 2 stays closer to it.',
    trace: 'M122 128 C180 128 198 116 239 100 S350 83 464 82',
    second: 'M122 95 C196 85 212 80 274 82 S404 81 464 82',
  },
  'read-the-graph': {
    label: 'Pitch over time',
    description: 'Time moves from left to right. The trace rises above the target, then falls below it.',
    trace: 'M122 104 C166 102 191 56 249 51 S336 108 464 118',
  },
  limits: {
    label: 'Vibrato and an unvoiced gap',
    description: 'Vibrato is a wave around the target. Where there is no clear pitch, the line breaks rather than dropping.',
    trace: 'M122 82 q12 -24 24 0 t24 0 t24 0 t24 0 t24 0 M318 82 q12 -24 24 0 t24 0 t24 0 t24 0 t24 0 t24 0',
  },
} as const;

export function PitchIllustration({ section }: { section: string }) {
  if (!Object.prototype.hasOwnProperty.call(plots, section)) return null;
  const plot = plots[section as keyof typeof plots];
  return (
    <figure className="ss-panel ss-prose">
      <svg width="500" height="176" viewBox="0 0 500 176" role="img" aria-labelledby={`${section}-plot-title ${section}-plot-desc`}>
        <title id={`${section}-plot-title`}>{plot.label}</title>
        <desc id={`${section}-plot-desc`}>{plot.description}</desc>
        <path d="M110 26V142H478" fill="none" stroke="currentColor" opacity=".45" />
        <path d="M110 82H478" fill="none" stroke="currentColor" strokeDasharray="5 4" />
        <path d={plot.trace} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        {'second' in plot && <path d={plot.second} fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="10 5" />}
        <g fill="currentColor" fontSize="17">
          <text x="25" y="42">Higher</text><text x="25" y="87">Target</text><text x="25" y="137">Lower</text>
          <text x="272" y="166">Time →</text>
          {'second' in plot && <><text x="140" y="121">Take 1</text><text x="140" y="72">Take 2</text></>}
        </g>
      </svg>
      <figcaption>{plot.label}</figcaption>
    </figure>
  );
}
