import { useState } from 'react';
import RebootOpening from './components/RebootOpening.jsx';
import SecondAct from './components/SecondAct.jsx';
import ThirdAct from './components/ThirdAct.jsx';

export default function App() {
  const [scene, setScene] = useState('opening');

  return (
    <div className="app-shell">
      {scene === 'opening' ? (
        <RebootOpening onTransition={() => setScene('act2')} />
      ) : scene === 'act2' ? (
        <SecondAct onReplay={() => setScene('opening')} onContinue={() => setScene('act3')} />
      ) : (
        <ThirdAct onReplay={() => setScene('opening')} onBack={() => setScene('act2')} />
      )}
    </div>
  );
}
