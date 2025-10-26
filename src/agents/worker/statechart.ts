import { StateChart } from "@tkottke90/statecharts";
import fs from 'node:fs';
import path from 'node:path';
import { AgentConstructor } from "./base.js";


export function StateChartMixin<TBase extends AgentConstructor>(Base: TBase) {
  return class ClassWithStatechart extends Base {
    // Tell typescript not to worry about this variable initialization
    statechart!: StateChart;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    constructor(...args: any[]) {
      super(...args);

      // Registers the setup for this mixin
      this.initializationRegistry.push(() => {
        const logger = this.logger.createChildLogger('StateChart')

        const filePath = path.resolve(
          this.agentConfig.statechart.replace('file://', '')
        )

        try {
          logger.debug('[Module: Statecharts] Loading Statechart from: ' + filePath);

          this.statechart = StateChart.fromXML(
            fs.readFileSync(filePath, 'utf8')
          );
        } catch (error) {
          logger.error('[Module: Statecharts] Failed to load file from statechart')

          throw error;
        }
      })
    }


  }
}