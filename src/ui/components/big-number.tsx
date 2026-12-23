/** A headline number whose digits do not shift sideways as it changes. */
export function BigNumber({ text, class: extra = '' }: { text: string; class?: string }) {
  return (
    <span class={`ui-bignum ${extra}`}>
      <span class="ui-sr">{text}</span>
      <span aria-hidden="true">
        {[...text].map((c, i) => (c >= '0' && c <= '9' ? <i key={i}>{c}</i> : c))}
      </span>
    </span>
  );
}
