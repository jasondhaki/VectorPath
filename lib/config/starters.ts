// Free starting points. Titles, links and free access were checked on STARTERS_CHECKED against the Microsoft Learn catalog
// API, the OpenStax books API and each MIT OpenCourseWare page. No subject expert has reviewed them, and they never change
// the hour estimates.
export const STARTERS_CHECKED = "2026-12-24";
export interface Starter { title: string; provider: string; /** Stated by the provider; most textbooks and lecture courses state none. */ minutes?: number; url: string }

const ms = (title: string, minutes: number, slug: string): Starter => ({ title, minutes, provider: "Microsoft Learn", url: `https://learn.microsoft.com/en-us/training/paths/${slug}/` });
const book = (title: string, slug: string): Starter => ({ title, provider: "OpenStax textbook", url: `https://openstax.org/details/books/${slug}` });
const mit = (title: string, slug: string): Starter => ({ title, provider: "MIT OpenCourseWare", url: `https://ocw.mit.edu/courses/${slug}/` });

const OFFICE = book("Workplace Software and Skills", "workplace-software-skills");
const WRITING = book("Writing Guide with Handbook", "writing-guide");
const MATHS = book("Contemporary Mathematics", "contemporary-mathematics");
const MANAGEMENT = book("Principles of Management", "principles-management");
const PEOPLE = book("Organizational Behavior", "organizational-behavior");
const STUDY = book("Preparing for College Success", "preparing-for-college-success");
const SYSTEMS = mit("Fundamentals of Systems Engineering", "16-842-fundamentals-of-systems-engineering-fall-2015");
const NEGOTIATION = mit("The Art and Science of Negotiation", "11-011-the-art-and-science-of-negotiation-spring-2006");

export const STARTERS: Readonly<Record<string, Starter>> = {
  "onet-sw:python": ms("Get Started with Python Programming: Part 1 - Fundamentals", 192, "get-started-with-python-fundamentals"),
  "onet-sw:structured-query-language-sql": ms("Query and modify data with Transact-SQL", 345, "get-started-querying-with-transact-sql"),
  "onet-sw:microsoft-power-bi": ms("Prepare and visualize data with Microsoft Power BI", 492, "prepare-visualize-data-power-bi"),
  "onet-sw:cascading-style-sheets-css": ms("Build web pages with HTML and CSS for beginners", 81, "build-web-pages-html-css-for-beginners"),
  "onet-sw:csharp": ms("Write your first code using C# (Get started with C#, Part 1)", 159, "get-started-c-sharp-part-1"),
  "onet-sw:git": ms("GitHub Foundations Part 1 of 2", 463, "github-foundations"),
  "onet-sw:microsoft-active-directory": ms("Administer Active Directory Domain Services", 313, "administer-active-directory-domain-services"),
  "onet-sw:microsoft-outlook": ms("Discover new Outlook for Windows", 139, "discover-new-outlook-windows"),
  "onet-sw:microsoft-excel": OFFICE,
  "onet-sw:microsoft-powerpoint": OFFICE,
  "onet-sw:microsoft-word": OFFICE,
  "onet-sw:cpp": mit("Introduction to C++", "6-096-introduction-to-c-january-iap-2011"),
  "onet:2.A.1.a": WRITING, // Reading Comprehension
  "onet:2.A.1.c": WRITING, // Writing
  "onet:2.A.1.d": mit("Management Communication for Undergraduates", "15-279-management-communication-for-undergraduates-fall-2012"), // Speaking
  "onet:2.A.1.e": MATHS, // Mathematics (skill)
  "onet:2.A.2.c": STUDY, // Learning Strategies
  "onet:2.B.1.a": PEOPLE, // Social Perceptiveness
  "onet:2.B.1.c": NEGOTIATION, // Persuasion
  "onet:2.B.1.d": NEGOTIATION, // Negotiation
  "onet:2.B.4.g": SYSTEMS, // Systems Analysis
  "onet:2.B.4.h": SYSTEMS, // Systems Evaluation
  "onet:2.B.5.a": STUDY, // Time Management
  "onet:2.B.5.d": PEOPLE, // Management of Personnel Resources
  "onet:2.C.1.a": MANAGEMENT, // Administration and Management
  "onet:2.C.1.b": OFFICE, // Administrative
  "onet:2.C.1.d": book("Principles of Marketing", "principles-marketing"), // Sales and Marketing
  "onet:2.C.1.f": mit("Strategic HR Management", "15-660-strategic-hr-management-spring-2003"), // Personnel and Human Resources
  "onet:2.C.2.a": mit("Introduction to Operations Management", "15-760b-introduction-to-operations-management-spring-2004"), // Production and Processing
  "onet:2.C.3.a": ms("Exploring basic computer concepts", 105, "explore-basic-computer-concepts"), // Computers and Electronics
  "onet:2.C.3.c": mit("Design and Manufacturing I", "2-007-design-and-manufacturing-i-spring-2009"), // Design
  "onet:2.C.3.e": mit("How and Why Machines Work", "2-000-how-and-why-machines-work-spring-2002"), // Mechanical
  "onet:2.C.4.a": MATHS, // Mathematics (knowledge)
  "onet:2.C.4.b": book("College Physics 2e", "college-physics-2e"), // Physics
  "onet:2.C.4.c": book("Chemistry 2e", "chemistry-2e"), // Chemistry
  "onet:2.C.4.d": book("Concepts of Biology", "concepts-biology"), // Biology
  "onet:2.C.4.e": book("Psychology 2e", "psychology-2e"), // Psychology
  "onet:2.C.6": mit("Educational Theory and Practice I", "11-129-educational-theory-and-practice-i-fall-2011"), // Education and Training
  "onet:2.C.7.a": WRITING, // English Language
};

/** Search pages on free course sites. Results are not reviewed by VectorPath. */
export const searchLinks = (skill: string) => {
  const q = encodeURIComponent(skill);
  return [
    { provider: "MIT OpenCourseWare", url: `https://ocw.mit.edu/search/?q=${q}` },
    { provider: "OpenLearn", url: `https://www.open.edu/openlearn/local/ocwglobalsearch/search.php?q=${q}` },
  ];
};
