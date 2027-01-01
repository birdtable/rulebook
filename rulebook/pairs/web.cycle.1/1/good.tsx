export default { parameters: { a11y: { test: "error" } } };

// A carousel's own accessibility option is not a story's check.
export const options = { a11y: { enabled: false } };
export const Gallery = () => <Swiper a11y={{ enabled: false }} />;
