import { createVacpActions, createVacpProvider, installVacpRuntime, vacpHumanActor } from '@ethivia/vacp-sdk';
import { registerChartActions } from './actions.js';
import { registerData } from './data.js';
import { createProjection } from './projection.js';

export function connectVacp(page) {
  const { source, charts, project } = createProjection(page);
  const actions = createVacpActions();
  registerChartActions(actions, charts);
  const disposeData = registerData(actions, charts);
  const provider = createVacpProvider({ source, actions, subscribe: page.subscribe, project });
  const { runtime, dispose } = installVacpRuntime({ providers: [provider], exposeBridge: true });
  const stop = page.onHumanInteraction(message => {
    void runtime.record({ actor: vacpHumanActor, message }).catch(console.error);
  });
  return {
    runtime, provider, charts,
    dispose() {
      stop();
      dispose();
      disposeData();
    },
  };
}
