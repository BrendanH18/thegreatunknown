import { serveJobs } from '../core/jobs.worker'
import { terrainJob } from '../planet/terrain.worker'

serveJobs(terrainJob)
