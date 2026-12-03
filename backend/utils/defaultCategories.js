'use strict';

/**
 * Full priority-ordered library category catalog.
 * Programming Languages, Software Development, and Advanced Technology
 * receive top priority across filters, analytics, and listings.
 */
const DEFAULT_CATEGORIES = [
  // A. Programming Languages
  { name: 'C Programming', group: 'Programming Languages', icon: 'terminal', description: 'Systems programming, pointers, memory management, and ANSI/ISO C fundamentals.' },
  { name: 'C++', group: 'Programming Languages', icon: 'code-2', description: 'Modern C++, STL, templates, high-performance engineering, and systems design.' },
  { name: 'Java', group: 'Programming Languages', icon: 'coffee', description: 'Core Java, JVM internals, Spring ecosystem, and enterprise architecture.' },
  { name: 'Python', group: 'Programming Languages', icon: 'file-code', description: 'Python programming, automation, scripting, web backends, and scientific computing.' },
  { name: 'JavaScript', group: 'Programming Languages', icon: 'braces', description: 'Modern ES6+ JavaScript, browser APIs, asynchronous programming, and Node.js.' },
  { name: 'TypeScript', group: 'Programming Languages', icon: 'file-type', description: 'Static typing, advanced type systems, and scalable JavaScript engineering.' },
  { name: 'PHP', group: 'Programming Languages', icon: 'server', description: 'Server-side web development with PHP, Laravel, and modern MVC patterns.' },
  { name: 'C#', group: 'Programming Languages', icon: 'hash', description: '.NET ecosystem, C# language features, desktop, cloud, and backend engineering.' },
  { name: 'Go', group: 'Programming Languages', icon: 'zap', description: 'Concurrent systems programming, microservices, and network tools in Golang.' },
  { name: 'Rust', group: 'Programming Languages', icon: 'shield-check', description: 'Memory-safe systems programming, ownership, lifetimes, and WebAssembly.' },
  { name: 'Kotlin', group: 'Programming Languages', icon: 'smartphone', description: 'Modern JVM and Android development with expressive, null-safe Kotlin.' },
  { name: 'Swift', group: 'Programming Languages', icon: 'compass', description: 'Apple platform development for iOS, macOS, and SwiftUI applications.' },
  { name: 'Ruby', group: 'Programming Languages', icon: 'gem', description: 'Expressive object-oriented scripting and web applications with Ruby on Rails.' },

  // B. Software Development
  { name: 'Data Structures & Algorithms', group: 'Software Development', icon: 'git-fork', description: 'Algorithm analysis, trees, graphs, dynamic programming, and problem solving.' },
  { name: 'Object-Oriented Programming', group: 'Software Development', icon: 'boxes', description: 'Encapsulation, polymorphism, SOLID principles, and domain modeling.' },
  { name: 'Software Engineering', group: 'Software Development', icon: 'wrench', description: 'Software lifecycle, agile processes, requirements engineering, and reliability.' },
  { name: 'Web Development', group: 'Software Development', icon: 'globe', description: 'End-to-end standards of the modern web: HTTP, HTML5, CSS3, and web architecture.' },
  { name: 'Frontend Development', group: 'Software Development', icon: 'layout', description: 'UI engineering, accessibility, responsive CSS architecture, and browser performance.' },
  { name: 'Backend Development', group: 'Software Development', icon: 'server-cog', description: 'Server architecture, authentication, caching, queues, and scalable services.' },
  { name: 'Full-Stack Development', group: 'Software Development', icon: 'layers', description: 'Integrated frontend, API, database, and deployment engineering workflows.' },
  { name: 'Mobile App Development', group: 'Software Development', icon: 'tablet-smartphone', description: 'Native and cross-platform architecture, offline sync, and mobile UX.' },
  { name: 'API Development', group: 'Software Development', icon: 'webhook', description: 'RESTful API design, GraphQL, OpenAPI specs, versioning, and API security.' },
  { name: 'Database Management', group: 'Software Development', icon: 'database', description: 'Relational theory, indexing, transactions, query tuning, and storage engines.' },
  { name: 'SQL', group: 'Software Development', icon: 'table', description: 'PostgreSQL, MySQL, complex queries, window functions, and schema design.' },
  { name: 'NoSQL', group: 'Software Development', icon: 'hard-drive', description: 'MongoDB document modeling, Redis, wide-column stores, and distributed data.' },
  { name: 'Git & GitHub', group: 'Software Development', icon: 'git-branch', description: 'Version control workflows, branching strategies, pull requests, and collaboration.' },
  { name: 'Software Testing', group: 'Software Development', icon: 'check-circle-2', description: 'Unit, integration, end-to-end testing, TDD, and quality engineering.' },
  { name: 'System Design', group: 'Software Development', icon: 'network', description: 'Distributed systems, load balancing, sharding, replication, and scalability.' },
  { name: 'Clean Code', group: 'Software Development', icon: 'sparkles', description: 'Readable code craft, refactoring techniques, naming, and maintainability.' },
  { name: 'Design Patterns', group: 'Software Development', icon: 'shapes', description: 'Creational, structural, and behavioral patterns for resilient software.' },

  // C. Advanced Technology
  { name: 'Artificial Intelligence', group: 'Advanced Technology', icon: 'brain', description: 'Search, reasoning, autonomous agents, natural language processing, and LLMs.' },
  { name: 'Machine Learning', group: 'Advanced Technology', icon: 'cpu', description: 'Supervised and unsupervised learning, statistical models, and feature engineering.' },
  { name: 'Deep Learning', group: 'Advanced Technology', icon: 'orbit', description: 'Neural networks, transformers, backpropagation, and generative models.' },
  { name: 'Cybersecurity', group: 'Advanced Technology', icon: 'lock', description: 'Application security, cryptography, threat modeling, and defensive operations.' },
  { name: 'Ethical Hacking', group: 'Advanced Technology', icon: 'shield-alert', description: 'Penetration testing methodologies, vulnerability assessment, and OWASP.' },
  { name: 'Computer Networking', group: 'Advanced Technology', icon: 'wifi', description: 'TCP/IP, DNS, HTTP/3, routing protocols, and network troubleshooting.' },
  { name: 'Cloud Computing', group: 'Advanced Technology', icon: 'cloud', description: 'Cloud-native architectures, AWS, GCP, Azure, serverless, and IaC.' },
  { name: 'DevOps', group: 'Advanced Technology', icon: 'infinity', description: 'CI/CD pipelines, Docker, Kubernetes, observability, and site reliability.' },
  { name: 'Operating Systems', group: 'Advanced Technology', icon: 'monitor', description: 'Processes, concurrency, virtual memory, file systems, and Linux kernels.' },
  { name: 'Computer Architecture', group: 'Advanced Technology', icon: 'circuit-board', description: 'Digital logic, CPU pipelines, instruction sets, caches, and hardware design.' },
  { name: 'Internet of Things (IoT)', group: 'Advanced Technology', icon: 'radio', description: 'Embedded sensors, microcontrollers, MQTT protocols, and edge computing.' },
  { name: 'Data Science', group: 'Advanced Technology', icon: 'bar-chart-3', description: 'Data analysis, visualization, experimentation, and statistical inference.' },
  { name: 'Big Data', group: 'Advanced Technology', icon: 'database-zap', description: 'Distributed processing, Spark, Kafka streaming, and data warehouses.' },
  { name: 'Blockchain', group: 'Advanced Technology', icon: 'blocks', description: 'Consensus protocols, distributed ledgers, cryptography, and smart contracts.' },
  { name: 'Computer Vision', group: 'Advanced Technology', icon: 'scan-eye', description: 'Image processing, object detection, segmentation, and visual perception.' },

  // D. Other Categories
  { name: 'Mathematics', group: 'Other Categories', icon: 'sigma', description: 'Calculus, linear algebra, discrete mathematics, probability, and statistics.' },
  { name: 'Physics', group: 'Other Categories', icon: 'atom', description: 'Classical mechanics, electromagnetism, thermodynamics, and modern physics.' },
  { name: 'Chemistry', group: 'Other Categories', icon: 'flask-conical', description: 'Organic, inorganic, physical chemistry, and laboratory sciences.' },
  { name: 'Biology', group: 'Other Categories', icon: 'dna', description: 'Cell biology, genetics, ecology, and life sciences.' },
  { name: 'Science & Technology', group: 'Other Categories', icon: 'telescope', description: 'Interdisciplinary science, engineering breakthroughs, and popular science.' },
  { name: 'Business & Management', group: 'Other Categories', icon: 'briefcase', description: 'Strategy, leadership, operations, entrepreneurship, and organizational behavior.' },
  { name: 'Economics', group: 'Other Categories', icon: 'trending-up', description: 'Microeconomics, macroeconomics, public policy, and global markets.' },
  { name: 'Accounting', group: 'Other Categories', icon: 'calculator', description: 'Financial reporting, managerial accounting, auditing, and bookkeeping.' },
  { name: 'Finance', group: 'Other Categories', icon: 'landmark', description: 'Corporate finance, investment principles, banking, and risk analysis.' },
  { name: 'History', group: 'Other Categories', icon: 'scroll-text', description: 'World history, regional civilizations, historical archives, and geopolitics.' },
  { name: 'Literature', group: 'Other Categories', icon: 'feather', description: 'Classic and contemporary literature, poetry, essays, and literary criticism.' },
  { name: 'Novels', group: 'Other Categories', icon: 'book-open', description: 'Fiction, contemporary novels, mysteries, and literary storytelling.' },
  { name: 'Science Fiction', group: 'Other Categories', icon: 'rocket', description: 'Speculative fiction, space operas, dystopian classics, and futuristic worlds.' },
  { name: 'Biography', group: 'Other Categories', icon: 'user-round', description: 'Autobiographies, memoirs, and biographies of notable thinkers and leaders.' },
  { name: 'Self-Development', group: 'Other Categories', icon: 'sun', description: 'Productivity, habits, communication skills, and personal growth.' },
  { name: 'English Language', group: 'Other Categories', icon: 'languages', description: 'Grammar, academic writing, vocabulary, IELTS, and fluency.' },
  { name: 'Competitive Exam Preparation', group: 'Other Categories', icon: 'award', description: 'BCS, university admissions, GRE, GMAT, and aptitude preparation.' },
  { name: 'General Knowledge', group: 'Other Categories', icon: 'compass', description: 'Current affairs, encyclopedias, world geography, and reference guides.' },
  { name: 'Religious and Cultural Studies', group: 'Other Categories', icon: 'book-marked', description: 'Comparative religion, ethics, philosophy, and cultural heritage.' },
];

module.exports = { DEFAULT_CATEGORIES };
