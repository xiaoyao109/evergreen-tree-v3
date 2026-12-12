import './ui/stationery/lab.css';

// The lab is intentionally static: every plate shows the same structure with a
// different material system, so the comparison stays honest and screenshots
// cannot drift from the DOM. Small reveal used only for presentation.
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (!reduce) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });
  document.querySelectorAll('.plate, .mark-card, .material-card').forEach((node) => {
    node.classList.add('will-reveal');
    observer.observe(node);
  });
}
