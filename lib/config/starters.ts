// A few free starting points with the provider's own stated duration (Microsoft Learn catalog API, checked 2026-12-24).
// They are suggestions, not a vetted catalog, and never change the hour estimates.
export interface Starter { title: string; provider: string; minutes: number; url: string }

const ms = (title: string, minutes: number, slug: string): Starter => ({ title, minutes, provider: "Microsoft Learn", url: `https://learn.microsoft.com/en-us/training/paths/${slug}/` });

export const STARTERS: Readonly<Record<string, Starter>> = {
  "onet-sw:python": ms("Get Started with Python Programming: Part 1 - Fundamentals", 192, "get-started-with-python-fundamentals"),
  "onet-sw:structured-query-language-sql": ms("Query and modify data with Transact-SQL", 345, "get-started-querying-with-transact-sql"),
  "onet-sw:microsoft-power-bi": ms("Prepare and visualize data with Microsoft Power BI", 492, "prepare-visualize-data-power-bi"),
  "onet-sw:cascading-style-sheets-css": ms("Build web pages with HTML and CSS for beginners", 81, "build-web-pages-html-css-for-beginners"),
  "onet-sw:csharp": ms("Write your first code using C# (Get started with C#, Part 1)", 159, "get-started-c-sharp-part-1"),
  "onet-sw:git": ms("GitHub Foundations Part 1 of 2", 463, "github-foundations"),
  "onet-sw:microsoft-active-directory": ms("Administer Active Directory Domain Services", 313, "administer-active-directory-domain-services"),
};

/** Search pages on free course sites. Results are not reviewed by VectorPath. */
export const searchLinks = (skill: string) => {
  const q = encodeURIComponent(skill);
  return [
    { provider: "MIT OpenCourseWare", url: `https://ocw.mit.edu/search/?q=${q}` },
    { provider: "OpenLearn", url: `https://www.open.edu/openlearn/local/ocwglobalsearch/search.php?q=${q}` },
  ];
};
