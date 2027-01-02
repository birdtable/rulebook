// A style element ships rules outside the token-made classes.
export const Banner = () => (
  <div className="banner">
    <style>{".banner { color: red }"}</style>
  </div>
);
