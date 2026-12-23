import type { Format } from './export';
import type { Review, ScenarioText } from './scenario';
import type { AiChoice, ChangedFile, GenerateOptions, Job, JobReport, Project, Suite, Target } from './suite';

/** A few lines of a file, around the one that matters. */
export interface Snippet {
  first: number;
  lines: string[];
}

export interface RunningState {
  jobs: Job[];
  reports: { suite: number; report: JobReport }[];
}

/** What the interface can ask the main process to do, besides what the platform offers. */
export interface AiTestGeneratorApi {
  /** The folder has to be trusted already. */
  openProject(path: string): Promise<Project>;
  searchFiles(project: string, query: string): Promise<string[]>;
  /** null outside a Git repository. */
  listChanges(project: string): Promise<ChangedFile[] | null>;
  /** Asks for a text file. null when the user gives up. */
  readRequirements(): Promise<{ name: string; text: string } | null>;
  readSnippet(project: string, file: string, line: number | null): Promise<Snippet>;
  setCommand(project: string, command: string): Promise<void>;

  /** Creates it and, with an AI, starts to generate. Returns its id. */
  createSuite(project: string, target: Target, title: string, ai: AiChoice | null, options: GenerateOptions): Promise<number>;
  getSuite(id: number): Promise<Suite>;
  renameSuite(id: number, title: string): Promise<void>;
  deleteSuite(id: number): Promise<void>;
  /** Adds to what is there. How it went comes as an event. */
  generate(suite: number, ai: AiChoice, options: GenerateOptions): Promise<void>;

  /** Returns its id. */
  addScenario(suite: number, scenario: ScenarioText): Promise<number>;
  saveScenario(id: number, scenario: ScenarioText): Promise<void>;
  reviewScenarios(ids: number[], review: Review): Promise<void>;
  /** Up is negative. */
  moveScenario(id: number, places: number): Promise<void>;
  deleteScenario(id: number): Promise<void>;
  /** Asks where. Returns the name of the file, or null when the user gives up. */
  exportSuite(id: number, format: Format, onlyAccepted: boolean): Promise<string | null>;

  automate(suite: number, ai: AiChoice, scenarios: number[], request: string): Promise<void>;
  editProposal(suite: number, path: string, content: string): Promise<void>;
  /** Looks at the disk again, after a file has changed. */
  refreshProposal(suite: number): Promise<void>;
  discardProposal(suite: number): Promise<void>;
  /** Writes these files, and returns the ones that were written. */
  writeProposal(suite: number, paths: string[]): Promise<string[]>;

  /** Asks first, in a window of the system. false when the user says no. */
  runTests(suite: number, command: string, onlySuite: boolean): Promise<boolean>;
  stopJob(suite: number): Promise<void>;
  runningState(): Promise<RunningState>;
}

export const AI_TEST_GENERATOR_CHANNELS = {
  openProject: 'ai-test-generator:open-project',
  searchFiles: 'ai-test-generator:search-files',
  listChanges: 'ai-test-generator:list-changes',
  readRequirements: 'ai-test-generator:read-requirements',
  readSnippet: 'ai-test-generator:read-snippet',
  setCommand: 'ai-test-generator:set-command',
  createSuite: 'ai-test-generator:create-suite',
  getSuite: 'ai-test-generator:get-suite',
  renameSuite: 'ai-test-generator:rename-suite',
  deleteSuite: 'ai-test-generator:delete-suite',
  generate: 'ai-test-generator:generate',
  addScenario: 'ai-test-generator:add-scenario',
  saveScenario: 'ai-test-generator:save-scenario',
  reviewScenarios: 'ai-test-generator:review-scenarios',
  moveScenario: 'ai-test-generator:move-scenario',
  deleteScenario: 'ai-test-generator:delete-scenario',
  exportSuite: 'ai-test-generator:export-suite',
  automate: 'ai-test-generator:automate',
  editProposal: 'ai-test-generator:edit-proposal',
  refreshProposal: 'ai-test-generator:refresh-proposal',
  discardProposal: 'ai-test-generator:discard-proposal',
  writeProposal: 'ai-test-generator:write-proposal',
  runTests: 'ai-test-generator:run-tests',
  stopJob: 'ai-test-generator:stop-job',
  runningState: 'ai-test-generator:running-state',
} as const satisfies Record<keyof AiTestGeneratorApi, string>;
