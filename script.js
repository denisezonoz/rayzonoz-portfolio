(() => {
  const S = window.SITE;
  const $ = (sel, root = document) => root.querySelector(sel);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // Simple fields + links
  document.querySelectorAll("[data-field]").forEach((n) => {
    n.textContent = S[n.dataset.field] ?? "";
  });
  document.querySelectorAll('[data-link="linkedin"]').forEach((a) => (a.href = S.linkedin));
  $("#year").textContent = new Date().getFullYear();

  if (S.email) {
    const a = el("a", "btn btn--ghost", "Email");
    a.href = `mailto:${S.email}`;
    $("#contact-actions").append(a);
  }

  // Stats
  const stats = $("#stats");
  (S.stats || []).forEach((s) => {
    const d = el("div", "stat reveal");
    d.append(el("span", "stat__value chrome", s.value), el("span", "stat__label mono", s.label));
    stats.append(d);
  });

  // About
  (S.about || []).forEach((p) => $("#about-text").append(el("p", null, p)));

  // Experience
  const tl = $("#timeline");
  (S.experience || []).forEach((job) => {
    const li = el("li", "job reveal");
    const card = el("article", "job__card panel");
    const top = el("div", "job__top");
    top.append(el("h3", null, job.title), el("span", "mono job__dates", job.dates));
    const meta = el("p", "job__meta mono", [job.company, job.location].filter(Boolean).join("  ·  "));
    card.append(top, meta);
    if (Array.isArray(job.description) && job.description.length) {
      const ul = el("ul", "job__desc job__list");
      job.description.forEach((b) => ul.append(el("li", null, b)));
      card.append(ul);
    } else if (job.description) {
      card.append(el("p", "job__desc", job.description));
    }
    li.append(el("span", "job__node"), card);
    tl.append(li);
  });

  // Skills
  (S.skills || []).forEach((s) => $("#skills-list").append(el("li", "chip", s)));

  // Education
  (S.education || []).forEach((e) => {
    const li = el("li");
    li.append(el("strong", null, e.school), el("span", null, e.degree), el("span", "mono", e.dates));
    $("#edu-list").append(li);
  });

  // Spotlight that follows the cursor on panels
  document.addEventListener("pointermove", (e) => {
    document.querySelectorAll(".panel").forEach((p) => {
      const r = p.getBoundingClientRect();
      p.style.setProperty("--mx", `${e.clientX - r.left}px`);
      p.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
  });

  // Hero parallax
  const bg = $(".hero__bg");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce) {
    addEventListener("scroll", () => {
      bg.style.transform = `translateY(${scrollY * 0.25}px) scale(1.05)`;
    }, { passive: true });
  }

  // Scroll reveal
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add("in");
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((n, i) => {
    n.style.transitionDelay = `${(i % 4) * 80}ms`;
    io.observe(n);
  });

  // Nav background once scrolled
  const nav = $(".nav");
  addEventListener("scroll", () => nav.classList.toggle("nav--solid", scrollY > 40), { passive: true });
})();
