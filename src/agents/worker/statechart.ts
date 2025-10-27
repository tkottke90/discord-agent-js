import { StateChart,  } from "@tkottke90/statecharts";
import fs from 'node:fs';
import path from 'node:path';
import { AgentConstructor } from "./base.js";

type StateChartOptions = Parameters<typeof StateChart.fromXML>[1]

export function StateChartMixin<TBase extends AgentConstructor>(Base: TBase) {
  return class ClassWithStatechart extends Base {
    // Tell typescript not to worry about this variable initialization
    statechart!: StateChart;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    constructor(...args: any[]) {
      super(...args);
    }

    loadStatechart(options: StateChartOptions) {
      const logger = this.logger.createChildLogger('StateChart')
      
      const filePath = path.resolve(
        this.agentConfig.statechart.replace('file://', '')
      )

      try {
        logger.debug('[Module: Statecharts] Loading Statechart from: ' + filePath);

        this.statechart = StateChart.fromXML(
          fs.readFileSync(filePath, 'utf8'),
          options
        );

        

      } catch (error) {
        logger.error('[Module: Statecharts] Failed to load file from statechart')

        throw error;
      }

    }
  }
}