import { Module } from '@nestjs/common';
import { ProjectProposalsController } from './project-proposals.controller';
import { ProjectProposalsService } from './project-proposals.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  controllers: [ProjectsController, ProjectProposalsController],
  providers: [ProjectsService, ProjectProposalsService]
})
export class ProjectsModule {}
