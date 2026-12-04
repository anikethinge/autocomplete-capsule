import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const DICT_PATH = path.join(DATA_DIR, "dictionary.json");
const MORE_DICT_PATH = path.join(DATA_DIR, "more-dictionary.json");
const BIGRAM_PATH = path.join(DATA_DIR, "bigrams.json");
const TRIGRAM_PATH = path.join(DATA_DIR, "trigrams.json");

if (
  process.argv.includes("--if-missing") &&
  fs.existsSync(DICT_PATH) &&
  fs.existsSync(MORE_DICT_PATH) &&
  fs.existsSync(BIGRAM_PATH) &&
  fs.existsSync(TRIGRAM_PATH)
) {
  process.exit(0);
}

fs.mkdirSync(DATA_DIR, { recursive: true });

const PURE_ENGLISH_RE = /^[a-z]{2,24}(?:-[a-z]{2,14})?$/;

const BLOCKED_WORDS = new Set([
  "theek", "bahut", "bhai", "kal", "milte", "hai", "aur", "kya", "nahi", "haan",
  "accha", "acha", "yaar", "dost", "chalo", "karo", "mera", "tera", "apna",
  "kuch", "sab", "thik", "mast", "boss", "guru", "machaa", "macha", "maga",
  "da", "la", "le", "de", "se", "ka", "ki", "ko", "ne", "pe", "me",
  "xxx", "wtf", "lmao", "rofl", "brb", "idk", "tbh", "smh", "af", "btw",
  "porn", "porno", "pornography", "sex", "sexy", "nude", "nudes", "naked",
  "fuck", "fucking", "fucked", "shit", "bitch", "ass", "asshole", "bastard",
  "dick", "cock", "pussy", "boobs", "tits", "hentai", "milf", "erotic",
  "escort", "viagra", "cialis", "casino", "gambling", "slut", "whore",
  "cunt", "fag", "retard", "anal", "bdsm", "fetish", "stripper", "camgirl",
]);

const CURATED_TECH = [
  "accessibility", "algorithm", "algorithmic", "algorithms", "analytics", "architecture",
  "asynchronous", "authentication", "authorization", "autocomplete", "autocompletion",
  "automation", "backend", "benchmark", "benchmarking", "bootstrap", "breakpoints",
  "browser", "caching", "callback", "checkpoint", "chromium", "cloud", "clustering",
  "codebase", "compiler", "component", "components", "compression", "concurrency",
  "configuration", "container", "containerization", "continuous", "cryptography",
  "cybersecurity", "dashboard", "database", "databases", "debugging", "declarative",
  "dependency", "dependencies", "deployment", "determinism", "developer", "developers",
  "diagnostics", "distributed", "documentation", "dockerfile", "encapsulation",
  "encryption", "endpoint", "endpoints", "engine", "engineering", "environment",
  "execution", "extension", "framework", "frameworks", "frontend", "function",
  "functionality", "github", "graphql", "hackathon", "hardware", "heuristic",
  "immutable", "implementation", "indexing", "infrastructure", "inheritance",
  "initialization", "instrumentation", "integration", "interface", "interfaces",
  "interpolation", "iteration", "javascript", "kubernetes", "latency", "levenshtein",
  "library", "lifecycle", "localhost", "logging", "maintainability", "manifest",
  "memory", "metadata", "microservice", "microservices", "middleware", "migration",
  "modular", "monitoring", "namespace", "networking", "normalization", "observability",
  "offline", "optimization", "optimize", "orchestration", "pagination", "parallelism",
  "parameter", "parameters", "parsing", "payload", "performance", "persistence",
  "pipeline", "platform", "polymorphism", "postgresql", "precision", "prefix",
  "preprocessing", "profiling", "programming", "protocol", "prototype", "provisioning",
  "query", "ranking", "recursion", "refactor", "refactoring", "regression", "reliability",
  "rendering", "repository", "responsiveness", "restoration", "routing", "runtime",
  "scalability", "scalable", "schema", "scripting", "security", "segmentation",
  "serialization", "serverless", "service", "session", "simulation", "snapshot",
  "software", "specification", "sqlite", "staging", "stateful", "stateless",
  "streaming", "structure", "structures", "suggestion", "suggestions", "synchronization",
  "syntax", "telemetry", "template", "terminal", "testing", "threading", "throughput",
  "timestamp", "tokenization", "tooltip", "transaction", "transpiler", "trie",
  "troubleshooting", "typescript", "validation", "variable", "vectorization",
  "verification", "versioning", "virtualization", "visualization", "webhook",
  "websocket", "workflow", "workspace"
];

const CURATED_FORMAL = [
  "acknowledge", "acknowledgement", "actionable", "additionally", "agenda",
  "agreement", "alignment", "announcement", "apologize", "appreciate",
  "appreciation", "approval", "approximately", "arrangement", "assessment",
  "assignment", "assistance", "associated", "attached", "attachment",
  "attendance", "availability", "available", "background", "beneficial",
  "briefing", "calendar", "candidate", "capability", "clarification",
  "clarify", "collaborate", "collaboration", "colleague", "commitment",
  "communication", "compensation", "competitive", "compliance", "comprehensive",
  "concern", "conclusion", "conference", "confidential", "confirm",
  "confirmation", "congratulations", "consensus", "consequently", "consideration",
  "consistent", "consultation", "contact", "context", "contingency",
  "continuation", "contract", "contribution", "convenience", "convenient",
  "coordinate", "coordination", "correspondence", "criteria", "customer",
  "deadline", "decision", "dedicated", "deliverable", "deliverables",
  "delivery", "department", "description", "designation", "destination",
  "detail", "detailed", "determination", "development", "discussion",
  "distribute", "distribution", "document", "documents", "duration",
  "effective", "effectively", "effectiveness", "efficiency", "efficient",
  "elaborate", "eligible", "emphasis", "employee", "employment",
  "enclose", "enclosed", "encouragement", "endorsement", "engagement",
  "ensure", "enterprise", "enthusiastic", "entirely", "essential",
  "establish", "estimate", "estimation", "evaluate", "evaluation",
  "eventually", "evidence", "excellent", "exception", "executive",
  "expectation", "expectations", "expedite", "experience", "expertise",
  "explanation", "extension", "external", "facilitate", "facilities",
  "feedback", "finalize", "financial", "flexibility", "flexible",
  "follow-up", "forecast", "formal", "forward", "foundation",
  "framework", "frequently", "fulfill", "furthermore", "genuine",
  "gratitude", "guidance", "guideline", "guidelines", "highlight",
  "hospitality", "immediately", "impact", "implement", "implication",
  "implications", "important", "improvement", "include", "including",
  "incorporate", "increase", "independent", "indicate", "individual",
  "industry", "information", "initiative", "innovation", "inquire",
  "inquiry", "insight", "inspection", "instruction", "instructions",
  "integrity", "intention", "interaction", "internal", "interview",
  "introduction", "inventory", "investment", "invitation", "invoice",
  "leadership", "logistics", "maintenance", "management", "manager",
  "mandatory", "meanwhile", "measurement", "meeting", "memorandum",
  "mentorship", "milestone", "milestones", "motivation", "necessary",
  "negotiation", "nevertheless", "notification", "objective", "objectives",
  "obligation", "observation", "occasionally", "onboarding", "operational",
  "operations", "opportunity", "organization", "orientation", "outcome",
  "outcomes", "outline", "outstanding", "overview", "ownership",
  "participation", "partner", "partnership", "pending", "performance",
  "permission", "perspective", "planning", "pleasure", "policy",
  "portfolio", "position", "possibility", "potential", "practical",
  "practice", "preceding", "precision", "preference", "preliminary",
  "preparation", "prepare", "presentation", "prioritize", "priority",
  "privacy", "procedure", "procedures", "proceed", "process",
  "productivity", "professional", "proficiency", "profile", "program",
  "progress", "project", "projection", "prominent", "proposal",
  "prospect", "provide", "provision", "publication", "punctuation",
  "qualification", "qualified", "quality", "quarterly", "question",
  "questionnaire", "recommendation", "recruitment", "reference", "regarding",
  "regards", "registration", "regularly", "regulation", "relationship",
  "relevant", "reliable", "reminder", "representative", "request",
  "requirement", "requirements", "reschedule", "research", "resolution",
  "resource", "resources", "respectfully", "response", "responsibility",
  "responsible", "resume", "retention", "review", "revision",
  "satisfaction", "schedule", "scheduled", "selection", "seminar",
  "separate", "sequence", "signature", "significant", "sincerely",
  "solution", "solutions", "specialist", "specifically", "specification",
  "stakeholder", "stakeholders", "standard", "statement", "strategy",
  "submission", "submit", "subscribe", "subscription", "substantial",
  "success", "successful", "successfully", "sufficient", "suggest",
  "summary", "supervision", "support", "sustainability", "symposium",
  "target", "technical", "technique", "technology", "temporary",
  "therefore", "thorough", "thoroughly", "timeline", "tomorrow",
  "training", "transcript", "transition", "transparent", "transportation",
  "unfortunately", "university", "upcoming", "update", "updated",
  "urgent", "utilization", "valuable", "verification", "visibility",
  "warranty", "welcome", "yesterday"
];

const CURATED_ACADEMIC = [
  "abstract", "academia", "academic", "accuracy", "acquisition", "analysis",
  "analytical", "annotation", "anomaly", "anthology", "apparatus", "appendix",
  "applicable", "approximation", "argument", "artifact", "assumption", "asymmetry",
  "bibliography", "biochemistry", "biology", "calibration", "causality", "characteristic",
  "characteristics", "chronological", "citation", "classification", "cognition",
  "cognitive", "coherence", "commentary", "comparative", "comparison", "compilation",
  "complexity", "computation", "computational", "conception", "conceptual", "concordance",
  "conjecture", "consequence", "consistency", "constraint", "contradiction", "contrast",
  "convergence", "corollary", "corpus", "correlation", "credibility", "critique",
  "curriculum", "deduction", "definition", "demonstrate", "demonstration", "derivation",
  "descriptive", "deviation", "diagram", "dialectic", "dichotomy", "differential",
  "dimension", "discourse", "discrepancy", "dissertation", "distinction", "distribution",
  "divergence", "doctrine", "domain", "empirical", "empirically", "encyclopedia",
  "enumeration", "epistemology", "equation", "equilibrium", "equivalence", "errata",
  "estimation", "ethics", "etymology", "examine", "excerpt", "exemplify",
  "experiment", "experimental", "explanation", "explanatory", "explicit", "exploration",
  "exponential", "extrapolation", "factor", "fallacy", "feasibility", "finite",
  "formulation", "frequency", "fundamental", "generalization", "geometry", "grammar",
  "granularity", "heuristic", "hierarchy", "histogram", "homogeneity", "hypothesis",
  "hypothetical", "identical", "identification", "ideology", "illustration", "inference",
  "infinite", "inquiry", "interpretation", "interval", "invariant", "investigation",
  "journal", "justification", "lexicon", "linguistics", "literature", "logarithm",
  "logic", "logical", "longitudinal", "magnitude", "manuscript", "mathematics",
  "matrix", "mechanism", "methodology", "metric", "microscopy", "modeling",
  "monograph", "morphology", "narrative", "notation", "numerical", "observation",
  "ontology", "operationalize", "optimal", "orthography", "paradigm", "paradox",
  "parameter", "paraphrase", "pedagogy", "percentile", "perception", "phenomenon",
  "philosophy", "phonetics", "plausibility", "pluralism", "postulate", "pragmatics",
  "precedent", "precision", "predicate", "prediction", "premise", "probability",
  "probabilistic", "proposition", "protocol", "qualitative", "quantify", "quantitative",
  "quotation", "rational", "reasoning", "reciprocal", "reduction", "redundancy",
  "refutation", "regression", "relevance", "reliability", "replication", "representation",
  "reproducibility", "residual", "rhetoric", "rigorous", "sampling", "scholarship",
  "scientific", "semantics", "seminar", "significance", "simulation", "sociology",
  "spectrum", "statistical", "statistics", "stochastic", "structural", "subjective",
  "subsequent", "substantiate", "summary", "syllogism", "symmetry", "symposium",
  "synthesis", "systematic", "taxonomy", "terminology", "theorem", "theoretical",
  "theory", "thesis", "topology", "trajectory", "transcription", "transformation",
  "transition", "treatise", "typology", "uncertainty", "underlying", "uniformity",
  "universal", "validity", "variability", "variance", "verification", "vocabulary"
];

const CURATED_EVERYDAY = [
  "accommodate", "accommodation", "accomplish", "achievement", "actually", "address",
  "afternoon", "almost", "already", "although", "always", "amazing",
  "another", "answer", "anything", "anywhere", "apparently", "appearance",
  "appointment", "appreciate", "around", "arrive", "article", "awesome",
  "because", "become", "before", "beginning", "believe", "benefit",
  "between", "birthday", "breakfast", "brilliant", "brother", "building",
  "business", "calendar", "careful", "carefully", "celebrate", "certainly",
  "challenge", "change", "channel", "character", "check", "children",
  "choice", "choose", "christmas", "clearly", "coffee", "collect",
  "college", "comfortable", "comment", "community", "company", "compare",
  "complete", "completely", "computer", "condition", "confident", "connect",
  "connection", "consider", "continue", "conversation", "correct", "correctly",
  "country", "couple", "course", "create", "creative", "culture",
  "currently", "customer", "daily", "daughter", "decide", "decision",
  "definitely", "delicious", "deliver", "describe", "design", "despite",
  "detail", "determine", "develop", "different", "difficult", "dinner",
  "direction", "disappoint", "discover", "discuss", "distance", "document",
  "download", "during", "earlier", "easily", "education", "effective",
  "effort", "either", "element", "embarrass", "emergency", "emotion",
  "energy", "enjoy", "enough", "ensure", "enter", "entertainment",
  "entire", "environment", "especially", "evening", "event", "eventually",
  "everyone", "everything", "everywhere", "exact", "exactly", "example",
  "excellent", "except", "excited", "exciting", "exercise", "expect",
  "expensive", "experience", "explain", "explore", "express", "extra",
  "extremely", "family", "fantastic", "favorite", "feature", "feeling",
  "festival", "finally", "finance", "fitness", "focus", "follow",
  "following", "forever", "forget", "forward", "freedom", "friend",
  "friendly", "friends", "future", "gallery", "general", "generally",
  "generate", "generous", "getting", "grateful", "great", "grocery",
  "ground", "growth", "guarantee", "guess", "habit", "happen",
  "happening", "happiness", "happy", "health", "healthy", "helpful",
  "herself", "himself", "history", "holiday", "homework", "honest",
  "honestly", "hopefully", "hospital", "hotel", "however", "hundred",
  "hungry", "husband", "idea", "identify", "imagine", "immediate",
  "immediately", "important", "importantly", "improve", "include", "including",
  "income", "increase", "incredible", "indeed", "independent", "indicate",
  "individual", "industry", "influence", "information", "inside", "instead",
  "interest", "interesting", "internet", "interview", "introduce", "invite",
  "island", "issue", "itself", "jacket", "journey", "kitchen",
  "knowledge", "language", "laptop", "larger", "latest", "laugh",
  "launch", "leader", "learn", "learning", "leave", "lecture",
  "lesson", "letter", "level", "library", "license", "likely",
  "listen", "little", "living", "local", "location", "lonely",
  "looking", "machine", "magazine", "mainly", "maintain", "maintenance",
  "major", "manage", "manager", "manner", "market", "marketing",
  "marriage", "material", "matter", "maybe", "meaning", "meanwhile",
  "measure", "medical", "medicine", "medium", "member", "memory",
  "mention", "message", "method", "middle", "might", "million",
  "minute", "minutes", "mirror", "mission", "mistake", "mobile",
  "modern", "moment", "monday", "money", "monitor", "month",
  "monthly", "morning", "mother", "motion", "mountain", "movie",
  "music", "myself", "natural", "naturally", "nature", "nearly",
  "necessary", "needed", "neighbor", "neighborhood", "neither", "network",
  "never", "newspaper", "night", "nobody", "normal", "normally",
  "nothing", "notice", "number", "obviously", "occasion", "occasionally",
  "occur", "occurrence", "office", "often", "online", "opinion",
  "opportunity", "option", "options", "orange", "order", "ordinary",
  "original", "originally", "other", "others", "otherwise", "outside",
  "overall", "package", "paper", "parent", "parents", "particular",
  "particularly", "partner", "party", "passage", "passenger", "passion",
  "patient", "pattern", "payment", "peace", "people", "percent",
  "perfect", "perfectly", "perform", "perhaps", "period", "permanent",
  "perseverance", "person", "personal", "personally", "phone", "photo",
  "photograph", "phrase", "physical", "picture", "piece", "place",
  "planet", "planning", "plant", "platform", "player", "pleasant",
  "please", "pleasure", "plenty", "pocket", "point", "popular",
  "position", "positive", "possible", "possibly", "potential", "power",
  "powerful", "practical", "practice", "prefer", "prepare", "present",
  "pressure", "pretty", "prevent", "previous", "previously", "price",
  "primary", "principal", "principle", "print", "private", "privilege",
  "probably", "problem", "problems", "process", "produce", "product",
  "production", "program", "progress", "project", "promise", "proper",
  "properly", "property", "protect", "proud", "provide", "public",
  "publish", "purpose", "quality", "quarter", "question", "quick",
  "quickly", "quiet", "quietly", "quite", "rather", "reach",
  "react", "reading", "ready", "realize", "really", "reason",
  "reasonable", "receive", "recent", "recently", "recognize", "recommend",
  "record", "recover", "reduce", "refer", "reflect", "refresh",
  "regard", "region", "regular", "related", "relation", "release",
  "relevant", "reliable", "relief", "remain", "remember", "remind",
  "remote", "remove", "repair", "repeat", "replace", "reply",
  "report", "represent", "request", "require", "research", "resolve",
  "respect", "respond", "response", "rest", "restaurant", "result",
  "results", "resume", "return", "reveal", "review", "reward",
  "rhythm", "right", "river", "road", "routine", "running",
  "safety", "salary", "sample", "saturday", "saving", "schedule",
  "school", "science", "screen", "search", "season", "second",
  "secret", "section", "secure", "security", "select", "selection",
  "send", "senior", "sense", "sentence", "separate", "series",
  "serious", "seriously", "service", "session", "setting", "seven",
  "several", "shadow", "share", "sharing", "shelter", "shift",
  "shine", "short", "shortly", "should", "shoulder", "show",
  "shower", "signal", "silence", "silent", "silver", "similar",
  "similarly", "simple", "simply", "since", "single", "sister",
  "situation", "skill", "skills", "sleep", "slightly", "slowly",
  "small", "smart", "smile", "smooth", "social", "society",
  "software", "solution", "somebody", "somehow", "someone", "something",
  "sometimes", "somewhat", "somewhere", "soon", "sorry", "sound",
  "sounds", "source", "south", "space", "speak", "speaker",
  "special", "specific", "specifically", "speech", "speed", "spend",
  "spirit", "spring", "square", "stable", "staff", "stage",
  "stand", "standard", "start", "starting", "state", "statement",
  "station", "status", "stay", "steady", "still", "stock",
  "stomach", "stone", "store", "story", "straight", "strange",
  "strategy", "stream", "street", "strength", "stress", "strict",
  "strong", "strongly", "structure", "student", "students", "study",
  "studying", "stuff", "style", "subject", "submit", "success",
  "successful", "sudden", "suddenly", "suffer", "suggest", "suggestion",
  "summer", "sunday", "sunny", "super", "supply", "support",
  "suppose", "supposed", "sure", "surely", "surface", "surprise",
  "surprised", "surround", "survey", "survive", "sweet", "switch",
  "symbol", "system", "table", "tablet", "taking", "talent",
  "target", "taste", "teach", "teacher", "team", "technical",
  "technology", "telephone", "television", "tell", "temperature", "temporary",
  "tennis", "terms", "terrible", "test", "testing", "thank",
  "thanks", "theater", "their", "them", "theme", "themselves",
  "then", "theory", "there", "therefore", "these", "they",
  "thing", "things", "think", "thinking", "third", "thirsty",
  "thirty", "this", "those", "though", "thought", "thousand",
  "thread", "three", "through", "throughout", "throw", "thursday",
  "ticket", "tight", "time", "timeline", "times", "tired",
  "title", "today", "together", "tomorrow", "tonight", "topic",
  "total", "totally", "touch", "tough", "toward", "towards",
  "tower", "track", "trade", "tradition", "traditional", "traffic",
  "train", "training", "transfer", "transform", "translate", "transport",
  "travel", "treat", "treatment", "tree", "trend", "trial",
  "trick", "tried", "trip", "trouble", "truck", "truly",
  "trust", "truth", "trying", "tuesday", "tunnel", "turn",
  "twelve", "twenty", "twice", "typical", "typically", "ultimate",
  "ultimately", "umbrella", "unable", "uncle", "under", "understand",
  "understanding", "unfortunately", "uniform", "unique", "unit", "united",
  "universe", "university", "unknown", "unless", "unlike", "unlikely",
  "until", "unusual", "update", "upgrade", "upload", "upon",
  "upper", "upset", "urban", "urgent", "usage", "useful",
  "user", "users", "usual", "usually", "utility", "vacation",
  "valid", "valley", "valuable", "value", "values", "variable",
  "variety", "various", "vehicle", "version", "versus", "vertical",
  "video", "videos", "view", "village", "virtual", "vision",
  "visit", "visitor", "visual", "voice", "volume", "volunteer",
  "waiting", "walking", "wallet", "wander", "want", "warm",
  "warning", "watch", "water", "wealth", "weapon", "weather",
  "website", "wedding", "wednesday", "week", "weekend", "weekly",
  "weight", "welcome", "welfare", "western", "whatever", "wheel",
  "whenever", "where", "whereas", "wherever", "whether", "which",
  "while", "whisper", "white", "whole", "whom", "whose",
  "widely", "widget", "width", "wife", "wild", "willing",
  "window", "windows", "winner", "winter", "wireless", "wisdom",
  "within", "without", "witness", "woman", "women", "wonder",
  "wonderful", "wood", "wooden", "word", "words", "work",
  "worker", "working", "workout", "works", "workshop", "world",
  "worried", "worry", "worse", "worst", "worth", "would",
  "write", "writer", "writing", "written", "wrong", "wrote",
  "yellow", "yesterday", "young", "yourself", "youth", "zero"
];

const CURATED_BIGRAMS = {
  hello: [["everyone", 98], ["there", 95], ["team", 90], ["world", 86], ["friends", 82]],
  hi: [["there", 98], ["everyone", 95], ["team", 90]],
  good: [["morning", 98], ["afternoon", 95], ["evening", 94], ["night", 90], ["luck", 88], ["idea", 86], ["work", 84], ["point", 82]],
  thank: [["you", 99]],
  thanks: [["for", 97], ["so", 92], ["again", 88], ["everyone", 85]],
  please: [["let", 97], ["find", 94], ["check", 90], ["confirm", 88], ["review", 86], ["send", 84], ["share", 82]],
  looking: [["forward", 98], ["for", 92], ["into", 86], ["at", 82]],
  forward: [["to", 99]],
  let: [["me", 97], ["us", 94], ["you", 85], ["them", 78]],
  see: [["you", 98], ["if", 84], ["what", 80]],
  you: [["soon", 94], ["know", 92], ["tomorrow", 90], ["later", 86], ["can", 91], ["have", 88], ["want", 85], ["need", 84]],
  how: [["are", 98], ["about", 90], ["to", 93], ["is", 86], ["do", 89], ["much", 88], ["many", 87], ["long", 86], ["can", 85]],
  what: [["is", 98], ["are", 94], ["do", 92], ["time", 90], ["about", 88], ["movie", 86], ["happened", 84], ["should", 83]],
  a: [["great", 97], ["good", 96], ["new", 95], ["quick", 93], ["simple", 92], ["better", 90], ["few", 89], ["lot", 88], ["list", 87], ["short", 86]],
  an: [["example", 97], ["important", 95], ["update", 94], ["overview", 92], ["option", 90], ["issue", 89], ["idea", 87]],
  the: [["best", 97], ["first", 95], ["same", 94], ["most", 93], ["following", 91], ["next", 90], ["main", 89], ["latest", 88], ["world", 86]],
  write: [["a", 98], ["an", 95], ["the", 93], ["some", 90], ["clear", 88], ["clean", 86], ["about", 85]],
  create: [["a", 98], ["an", 95], ["the", 92], ["your", 90], ["new", 89], ["custom", 86]],
  build: [["a", 98], ["an", 94], ["the", 92], ["scalable", 88], ["modern", 86]],
  explain: [["how", 97], ["why", 95], ["the", 94], ["what", 92], ["this", 90], ["in", 86]],
  summarize: [["the", 98], ["this", 95], ["each", 90], ["all", 88]],
  give: [["me", 98], ["you", 93], ["a", 92], ["us", 90], ["an", 88]],
  show: [["me", 98], ["how", 94], ["the", 92], ["all", 88], ["examples", 85]],
  tell: [["me", 98], ["us", 94], ["you", 92], ["the", 88]],
  make: [["sure", 98], ["a", 95], ["it", 94], ["the", 92], ["sense", 90], ["this", 88]],
  find: [["out", 97], ["the", 95], ["a", 94], ["more", 90], ["all", 88]],
  send: [["me", 96], ["the", 95], ["a", 93], ["you", 91], ["an", 89]],
  share: [["the", 96], ["a", 94], ["your", 92], ["this", 90], ["with", 88]],
  best: [["regards", 99], ["wishes", 94], ["practices", 90]],
  kind: [["regards", 99], ["of", 88]],
  warm: [["regards", 99], ["welcome", 88]],
  attached: [["is", 95], ["please", 92], ["document", 88], ["file", 86]],
  sounds: [["good", 98], ["great", 95], ["awesome", 88], ["reasonable", 84]],
  happy: [["to", 98], ["with", 86], ["about", 82]],
  working: [["on", 97], ["with", 92], ["from", 88], ["together", 84]],
  autocomplete: [["engine", 98], ["suggestions", 92], ["system", 88], ["algorithm", 86]],
  data: [["structures", 96], ["science", 92], ["pipeline", 88], ["analysis", 84]],
  machine: [["learning", 99]],
  artificial: [["intelligence", 99]],
  my: [["name", 97], ["email", 92], ["college", 90], ["project", 88], ["github", 86]],
  name: [["is", 99]],
  me: [["know", 98], ["check", 92], ["see", 90], ["send", 88], ["help", 86]],
  us: [["know", 98], ["schedule", 92], ["discuss", 90], ["connect", 88]],
  i: [["am", 98], ["have", 96], ["will", 95], ["would", 94], ["think", 92], ["need", 90], ["want", 88]],
  we: [["can", 97], ["are", 95], ["need", 93], ["should", 91], ["will", 90], ["have", 88]],
  can: [["you", 98], ["we", 95], ["help", 90], ["share", 88], ["check", 86]],
  could: [["you", 98], ["we", 94], ["be", 90], ["help", 86]],
  would: [["you", 96], ["like", 95], ["be", 92], ["love", 90], ["appreciate", 88]],
  want: [["to", 99]],
  need: [["to", 99]],
  going: [["to", 99]],
  able: [["to", 99]],
  feel: [["free", 99]],
  free: [["to", 99]],
  get: [["back", 96], ["started", 92], ["it", 88]],
  sorry: [["for", 98], ["about", 94], ["to", 92]],
  which: [["one", 97], ["is", 95], ["way", 90], ["movie", 86]],
  where: [["is", 98], ["are", 95], ["do", 92], ["can", 88]],
  when: [["is", 98], ["will", 95], ["are", 92], ["do", 88]],
  why: [["is", 97], ["are", 94], ["do", 92], ["not", 90]],
  movie: [["is", 98], ["was", 94], ["about", 90], ["tonight", 88], ["recommendations", 84]],
  coming: [["next", 98], ["soon", 96], ["out", 94], ["up", 92], ["home", 88]],
  is: [["coming", 92], ["the", 90], ["this", 88], ["it", 86], ["there", 84], ["not", 82]],
};

const CURATED_TRIGRAMS = {
  "what is": [["the", 98], ["your", 95], ["happening", 92], ["going", 90], ["coming", 88], ["this", 86]],
  "what movie": [["is", 98], ["are", 94], ["should", 92], ["do", 88]],
  "movie is": [["coming", 98], ["playing", 94], ["worth", 90], ["good", 86]],
  "is coming": [["next", 98], ["soon", 96], ["out", 94], ["up", 92], ["tomorrow", 88]],
  "coming next": [["week", 96], ["month", 94], ["year", 90]],
  "are you": [["available", 96], ["free", 94], ["able", 92], ["coming", 90], ["doing", 88]],
  "i am": [["working", 98], ["writing", 96], ["looking", 94], ["happy", 92], ["going", 90], ["available", 88], ["trying", 86], ["sorry", 84]],
  "i will": [["be", 98], ["send", 95], ["share", 92], ["check", 90], ["let", 88], ["get", 86], ["update", 84]],
  "i would": [["like", 98], ["love", 94], ["appreciate", 92], ["be", 90], ["recommend", 86], ["suggest", 84]],
  "i have": [["been", 96], ["attached", 94], ["updated", 92], ["reviewed", 90], ["completed", 88], ["sent", 86]],
  "i think": [["we", 96], ["it", 94], ["this", 92], ["that", 90], ["you", 86]],
  "i need": [["to", 98], ["some", 90], ["your", 88], ["more", 86]],
  "i want": [["to", 99]],
  "let me": [["know", 99], ["check", 95], ["see", 92], ["send", 90], ["share", 88], ["explain", 86], ["know if you", 84]],
  "let us": [["know", 98], ["discuss", 92], ["schedule", 90], ["connect", 88]],
  "please let": [["me know", 99], ["me", 95], ["us know", 92]],
  "looking forward": [["to", 99], ["to hearing from you", 96], ["to seeing you", 93], ["to working with you", 90]],
  "forward to": [["hearing", 96], ["seeing", 94], ["working", 92], ["meeting", 90], ["your", 86]],
  "thank you": [["for", 98], ["so much", 96], ["very much", 94], ["for your help", 90], ["for reaching out", 88]],
  "thanks for": [["the", 96], ["your", 95], ["reaching out", 92], ["sharing", 90], ["your help", 88], ["letting me know", 85]],
  "could you": [["please", 98], ["share", 94], ["send", 92], ["check", 90], ["confirm", 88], ["help", 86]],
  "can you": [["please", 97], ["help", 95], ["send", 92], ["share", 90], ["check", 88], ["confirm", 86]],
  "would you": [["like", 98], ["mind", 94], ["prefer", 90], ["be", 88]],
  "how are": [["you", 99], ["things", 92], ["we", 86]],
  "are you": [["available", 96], ["free", 94], ["able", 92], ["sure", 90], ["doing", 88]],
  "make sure": [["to", 96], ["you", 94], ["that", 92], ["everything", 88]],
  "as soon": [["as", 98], ["as possible", 96]],
  "soon as": [["possible", 99]],
  "in order": [["to", 99]],
  "feel free": [["to", 98], ["to reach out", 95], ["to ask", 92]],
  "happy to": [["help", 98], ["discuss", 94], ["share", 92], ["assist", 90], ["connect", 88]],
  "sounds good": [["to me", 98], ["thanks", 92]],
  "no problem": [["at all", 96], ["happy to help", 90]],
  "on my": [["way", 97], ["end", 92], ["side", 88]],
  "at the": [["moment", 96], ["same time", 92], ["end", 90], ["office", 84]],
  "by the": [["way", 98], ["end", 92], ["time", 90]],
  "in the": [["meantime", 94], ["future", 90], ["morning", 88], ["evening", 86]],
  "for the": [["update", 95], ["feedback", 92], ["delay", 90], ["project", 88]],
  "with the": [["team", 95], ["project", 92], ["latest", 90], ["implementation", 86]],
  "going to": [["be", 96], ["work", 92], ["check", 90], ["share", 88], ["need", 86]],
  "want to": [["make", 95], ["share", 92], ["check", 90], ["know", 88], ["discuss", 86]],
  "need to": [["be", 95], ["check", 92], ["update", 90], ["fix", 88], ["discuss", 86]],
  "able to": [["help", 95], ["make", 92], ["join", 90], ["complete", 88]],
  "have a": [["great", 97], ["good", 95], ["quick", 92], ["look", 90], ["question", 88]],
  "have any": [["questions", 98], ["updates", 92], ["feedback", 90], ["issues", 88]],
  "if you": [["have", 96], ["need", 94], ["want", 92], ["can", 90], ["would", 88]],
  "when you": [["have", 95], ["get", 94], ["are", 92], ["can", 90]],
  "do you": [["have", 97], ["want", 95], ["think", 92], ["know", 90], ["need", 88]],
  "did you": [["get", 96], ["see", 94], ["check", 92], ["have", 90]],
  "we can": [["schedule", 95], ["discuss", 94], ["review", 92], ["test", 90], ["proceed", 88]],
  "we need": [["to", 99]],
  "we are": [["working", 96], ["going", 92], ["currently", 90], ["planning", 88]],
  "working on": [["the", 95], ["this", 94], ["it", 92], ["a", 90]],
  "get back": [["to you", 98], ["to", 95]],
  "reach out": [["if", 95], ["to", 94], ["when", 90]],
  "is there": [["anything", 96], ["any", 94], ["a", 90]],
  "there is": [["a", 95], ["no", 94], ["an", 90]],
  "it is": [["a", 95], ["not", 94], ["working", 90], ["important", 88]],
  "this is": [["a", 96], ["the", 94], ["awesome", 90], ["great", 88]],
  "write a": [["clear", 97], ["short", 96], ["detailed", 94], ["simple", 93], ["quick", 92], ["summary", 90], ["python", 88], ["complete", 86]],
  "create a": [["new", 98], ["simple", 95], ["clean", 93], ["custom", 91], ["quick", 89], ["list", 87]],
  "build a": [["simple", 97], ["fast", 95], ["scalable", 93], ["modern", 91], ["complete", 89]],
  "make a": [["list", 97], ["plan", 95], ["quick", 93], ["decision", 91], ["simple", 89]],
  "explain how": [["to", 98], ["the", 95], ["this", 93], ["it", 91]],
  "explain the": [["difference", 97], ["concept", 95], ["main", 93], ["steps", 91], ["code", 89]],
  "explain why": [["this", 97], ["the", 95], ["it", 93]],
  "summarize the": [["key", 98], ["main", 96], ["article", 94], ["following", 92], ["document", 90]],
  "give me": [["a", 97], ["some", 95], ["the", 93], ["an", 91], ["five", 89]],
  "show me": [["how", 98], ["the", 95], ["an", 93], ["some", 91], ["examples", 89]],
  "tell me": [["about", 97], ["how", 95], ["what", 94], ["why", 92], ["more", 90]],
  "help me": [["with", 97], ["understand", 95], ["write", 94], ["fix", 92], ["build", 90]],
  "how do": [["i", 98], ["you", 96], ["we", 94], ["they", 91], ["people", 88]],
  "how can": [["i", 98], ["we", 96], ["you", 94], ["this", 90]],
  "how to": [["use", 97], ["build", 95], ["create", 94], ["fix", 93], ["improve", 92], ["write", 90], ["make", 88]],
  "how much": [["time", 97], ["does", 95], ["is", 93], ["more", 91]],
  "how many": [["times", 96], ["people", 94], ["ways", 92], ["days", 90]],
  "how long": [["does", 97], ["will", 95], ["did", 93], ["have", 91]],
  "what does": [["this", 97], ["it", 95], ["the", 93], ["that", 91]],
  "what can": [["i", 97], ["we", 95], ["you", 93], ["be", 90]],
  "what are": [["the", 98], ["some", 95], ["your", 93], ["you", 91]],
  "what kind": [["of", 99]],
  "why is": [["it", 97], ["this", 95], ["the", 94], ["there", 92], ["that", 90]],
  "why does": [["it", 97], ["this", 95], ["the", 93]],
  "why did": [["you", 96], ["they", 94], ["it", 92], ["the", 90]],
  "when will": [["you", 97], ["the", 95], ["it", 93], ["we", 91]],
  "where can": [["i", 98], ["we", 96], ["you", 93]],
  "where is": [["the", 98], ["this", 95], ["your", 93]],
  "compare the": [["two", 97], ["following", 95], ["options", 93], ["pros", 91]],
  "list the": [["top", 97], ["main", 95], ["best", 93], ["key", 91]],
  "i can": [["help", 97], ["send", 95], ["share", 94], ["check", 92], ["make", 90], ["see", 88]],
  "i should": [["be", 96], ["have", 94], ["check", 92], ["probably", 90]],
  "i just": [["wanted", 97], ["finished", 95], ["sent", 93], ["checked", 91], ["got", 89]],
  "i really": [["appreciate", 97], ["like", 95], ["enjoy", 93], ["need", 91], ["want", 89]],
  "you can": [["use", 97], ["check", 95], ["find", 94], ["download", 92], ["see", 90]],
  "you should": [["be", 96], ["try", 94], ["check", 92], ["always", 90]],
  "you will": [["need", 96], ["find", 94], ["see", 92], ["be", 90]],
  "please check": [["the", 97], ["if", 95], ["this", 93], ["out", 91]],
  "please send": [["me", 98], ["the", 95], ["us", 92], ["over", 90]],
  "please share": [["the", 97], ["your", 95], ["this", 93]],
  "please review": [["the", 97], ["this", 95], ["and", 93]],
  "trying to": [["figure", 96], ["understand", 95], ["fix", 94], ["build", 92], ["find", 90]],
  "planning to": [["build", 96], ["launch", 94], ["update", 92], ["meet", 90]],
  "used to": [["be", 97], ["create", 94], ["build", 92], ["handle", 90]],
  "supposed to": [["be", 98], ["work", 95], ["do", 93]],
  "based on": [["the", 98], ["your", 95], ["this", 93], ["recent", 91]],
  "according to": [["the", 98], ["recent", 94], ["our", 92]],
  "due to": [["the", 98], ["an", 94], ["recent", 91]],
  "instead of": [["using", 96], ["the", 95], ["making", 92], ["just", 90]],
  "in terms": [["of", 99]],
  "terms of": [["performance", 96], ["the", 95], ["quality", 93], ["cost", 91], ["time", 89]],
  "part of": [["the", 98], ["this", 95], ["our", 93], ["a", 91]],
  "end of": [["the", 98], ["this", 94], ["today", 91]],
  "start of": [["the", 98], ["this", 94], ["every", 90]],
  "out of": [["the", 97], ["memory", 94], ["date", 92], ["sync", 90]],
  "for example": [["if", 96], ["you", 95], ["the", 93], ["when", 91]],
  "right now": [["i", 96], ["we", 94], ["the", 92], ["it", 90]],
  "step by": [["step", 99]],
  "is a": [["great", 97], ["good", 95], ["simple", 94], ["better", 92], ["fast", 90], ["new", 88]],
  "for a": [["few", 97], ["quick", 95], ["new", 94], ["long", 92], ["better", 90]],
  "with a": [["few", 96], ["simple", 95], ["clear", 93], ["new", 91], ["great", 89]],
  "in a": [["few", 97], ["way", 95], ["single", 93], ["clean", 91], ["new", 89]],
  "have to": [["be", 97], ["do", 95], ["check", 93], ["make", 91], ["wait", 89]],
  "will be": [["available", 96], ["able", 95], ["ready", 93], ["great", 91], ["happy", 89]],
  "would be": [["great", 97], ["helpful", 95], ["awesome", 93], ["nice", 92], ["better", 90]],
  "best regards": [["and", 94]],
  "kind regards": [["and", 94]],
};

function isCleanEnglishWord(w, alphaSet) {
  if (!w || !PURE_ENGLISH_RE.test(w)) return false;
  if (BLOCKED_WORDS.has(w)) return false;
  if (alphaSet && w.includes("-")) {
    return w.split("-").every((part) => alphaSet.has(part));
  }
  if (alphaSet) return alphaSet.has(w);
  return true;
}

async function fetchText(url, label) {
  try {
    console.log(`Fetching ${label}...`);
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.text();
  } catch (err) {
    console.warn(`Could not fetch ${label} (${err.message}); using local fallback.`);
    return null;
  }
}

async function main() {
  const [alphaRaw, g20kRaw, en50kRaw, count2wRaw] = await Promise.all([
    fetchText("https://raw.githubusercontent.com/dwyl/english-words/master/words_alpha.txt", "dwyl/words_alpha.txt (English validator)"),
    fetchText("https://raw.githubusercontent.com/first20hours/google-10000-english/master/20k.txt", "google-10000-english/20k.txt"),
    fetchText("https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2016/en/en_50k.txt", "FrequencyWords/en_50k.txt"),
    fetchText("https://norvig.com/ngrams/count_2w.txt", "Norvig count_2w.txt (English bigrams)"),
  ]);

  let alphaSet = null;
  if (alphaRaw) {
    alphaSet = new Set();
    for (const line of alphaRaw.split(/\r?\n/)) {
      const w = line.trim().toLowerCase();
      if (w.length >= 2 && w.length <= 24) alphaSet.add(w);
    }
    console.log(`Loaded ${alphaSet.size.toLocaleString()} pure-English validation words.`);
  }

  const coreMap = new Map();
  const moreMap = new Map();

  // 1. Seed Core from Google 20k frequency list (validated against pure English)
  if (g20kRaw) {
    const lines = g20kRaw.split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter(Boolean);
    lines.forEach((word, i) => {
      if (!isCleanEnglishWord(word, alphaSet)) return;
      const freq = Math.max(250, Math.round(9400 - (i / lines.length) * 8900));
      if (!coreMap.has(word)) {
        coreMap.set(word, { word, freq, category: "general", tone: "neutral" });
      }
    });
  }

  // 2. Enrich Core + fill "More" database from FrequencyWords en_50k
  if (en50kRaw) {
    const lines = en50kRaw.split(/\r?\n/).filter(Boolean);
    const total = lines.length;
    lines.forEach((line, i) => {
      const spaceIdx = line.indexOf(" ");
      const word = (spaceIdx > 0 ? line.slice(0, spaceIdx) : line).trim().toLowerCase();
      if (!isCleanEnglishWord(word, alphaSet)) return;
      const freq = Math.max(40, Math.round(8800 - (i / total) * 8600));
      if (coreMap.has(word)) return;
      if (coreMap.size < 20000 && i < 24000) {
        coreMap.set(word, { word, freq, category: "general", tone: "neutral" });
      } else if (!moreMap.has(word)) {
        moreMap.set(word, { word, freq, category: "general", tone: "neutral" });
      }
    });
  }

  // 3. Also add extra validated English words from words_alpha (common 4..14 char words) into "More" up to 35k total in More
  if (alphaSet) {
    for (const word of alphaSet) {
      if (moreMap.size >= 35000) break;
      if (word.length < 4 || word.length > 15) continue;
      if (coreMap.has(word) || moreMap.has(word) || BLOCKED_WORDS.has(word)) continue;
      moreMap.set(word, { word, freq: 65, category: "general", tone: "neutral" });
    }
  }

  const TOP_FORMAL_BOOST = new Set([
    "please", "regards", "regarding", "sincerely", "appreciate", "attached",
    "available", "confirm", "schedule", "feedback", "meeting", "deadline",
    "follow-up", "acknowledge", "clarification", "collaboration", "deliverable",
  ]);

  // 4. Overlay curated high-value autocomplete packs into Core (and out of More so there are no duplicates)
  const applyCurated = (words, baseFreq, category, tone) => {
    words.forEach((raw) => {
      const word = raw.toLowerCase().trim();
      if (!word || BLOCKED_WORDS.has(word)) return;
      moreMap.delete(word);
      const prev = coreMap.get(word);
      const extra = TOP_FORMAL_BOOST.has(word) ? 220 : 0;
      const freq = Math.max(prev?.freq || 0, baseFreq) + extra;
      coreMap.set(word, { word, freq, category, tone });
    });
  };

  applyCurated(CURATED_EVERYDAY, 9000, "general", "neutral");
  applyCurated(CURATED_TECH, 8950, "tech", "tech");
  applyCurated(CURATED_FORMAL, 8850, "business", "formal");
  applyCurated(CURATED_ACADEMIC, 8800, "academic", "academic");

  const coreDict = Array.from(coreMap.values()).sort((a, b) => b.freq - a.freq || a.word.localeCompare(b.word));
  const moreDict = Array.from(moreMap.values()).sort((a, b) => b.freq - a.freq || a.word.localeCompare(b.word));

  const allowedWords = new Set([...coreMap.keys(), ...moreMap.keys()]);

  // 5. Build rich pure-English Bigrams from Norvig count_2w.txt + Curated Bigrams
  const bigramCollector = new Map();
  const addBigram = (prev, next, score) => {
    if (!bigramCollector.has(prev)) bigramCollector.set(prev, new Map());
    const m = bigramCollector.get(prev);
    m.set(next, Math.max(m.get(next) || 0, score));
  };

  if (count2wRaw) {
    const lines = count2wRaw.split(/\r?\n/);
    let maxCount = 0;
    const parsed = [];
    const isBigramWord = (w) => w === "a" || w === "i" || (w.length >= 2 && allowedWords.has(w));
    for (const line of lines) {
      if (!line) continue;
      const tab = line.indexOf("\t");
      if (tab <= 0) continue;
      const pair = line.slice(0, tab).trim().toLowerCase();
      const cnt = Number(line.slice(tab + 1).trim());
      const sp = pair.indexOf(" ");
      if (sp <= 0 || !Number.isFinite(cnt) || cnt < 70000) continue;
      const w1 = pair.slice(0, sp);
      const w2 = pair.slice(sp + 1);
      if (w1 === w2 || !isBigramWord(w1) || !isBigramWord(w2)) continue;
      if (BLOCKED_WORDS.has(w1) || BLOCKED_WORDS.has(w2)) continue;
      if (cnt > maxCount) maxCount = cnt;
      parsed.push([w1, w2, cnt]);
    }
    const logMax = Math.log10(Math.max(10, maxCount));
    for (const [w1, w2, cnt] of parsed) {
      const norm = Math.max(15, Math.min(95, Math.round((Math.log10(Math.max(10, cnt)) / logMax) * 95)));
      addBigram(w1, w2, norm);
    }
  }

  for (const [prev, pairs] of Object.entries(CURATED_BIGRAMS)) {
    for (const [next, score] of pairs) {
      addBigram(prev, next, score);
    }
  }

  const curatedKeys = new Set(Object.keys(CURATED_BIGRAMS));
  const sortedPrev = Array.from(bigramCollector.entries())
    .sort((a, b) => {
      const aCur = curatedKeys.has(a[0]) ? 1 : 0;
      const bCur = curatedKeys.has(b[0]) ? 1 : 0;
      if (aCur !== bCur) return bCur - aCur;
      const aMax = Math.max(...a[1].values());
      const bMax = Math.max(...b[1].values());
      return bMax - aMax;
    })
    .map(([k]) => k)
    .slice(0, 9500);
  const bigramsOut = {};
  let totalPairs = 0;
  for (const prev of sortedPrev) {
    const entries = Array.from(bigramCollector.get(prev).entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
    if (entries.length) {
      bigramsOut[prev] = entries;
      totalPairs += entries.length;
    }
  }

  fs.writeFileSync(DICT_PATH, JSON.stringify(coreDict), "utf-8");
  fs.writeFileSync(MORE_DICT_PATH, JSON.stringify(moreDict), "utf-8");
  fs.writeFileSync(BIGRAM_PATH, JSON.stringify(bigramsOut), "utf-8");
  fs.writeFileSync(TRIGRAM_PATH, JSON.stringify(CURATED_TRIGRAMS), "utf-8");

  console.log(`\nSeeded 100% Pure-English Databases:`);
  console.log(`  Core Dictionary : ${coreDict.length.toLocaleString()} words -> ${DICT_PATH}`);
  console.log(`  More Dictionary : ${moreDict.length.toLocaleString()} words -> ${MORE_DICT_PATH}`);
  console.log(`  Total Words     : ${(coreDict.length + moreDict.length).toLocaleString()} words`);
  console.log(`  English Bigrams : ${Object.keys(bigramsOut).length.toLocaleString()} keys (${totalPairs.toLocaleString()} pairs) -> ${BIGRAM_PATH}`);
  console.log(`  English Trigrams: ${Object.keys(CURATED_TRIGRAMS).length.toLocaleString()} phrase contexts -> ${TRIGRAM_PATH}\n`);
}

main();
