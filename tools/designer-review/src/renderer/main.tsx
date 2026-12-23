import '@platform/renderer/styles/index.css';
import './designer-review.css';
import { renderApp } from '@platform/renderer/app';
import { DesignerReview } from './DesignerReview';
import { followReview, loadProjects } from './store';

renderApp(DesignerReview, async () => {
  followReview();
  await loadProjects();
});
