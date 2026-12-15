import React from 'react';
import { useScopedOptions } from '../../api/scoped-options';

const selectedIds = event => Array.from(event.target.selectedOptions, option => option.value);

export function ScopeFields({ value, update, disabled }) {
  const projects = useScopedOptions('scoped-projects');
  const sites = useScopedOptions('scoped-sites');
  const availableSites = sites.data?.filter(site => value.projectIds.includes(site.projectId)) || [];
  return (
    <>
      <label>Projects <select multiple value={value.projectIds} disabled={disabled || !projects.isSuccess} onChange={event => {
        const projectIds = selectedIds(event);
        const allowedSites = sites.data?.filter(site => projectIds.includes(site.projectId)).map(site => site.id);
        update({ ...value, projectIds, siteIds: allowedSites ? value.siteIds.filter(id => allowedSites.includes(id)) : value.siteIds });
      }}>
        {projects.data?.map(project => <option key={project.id} value={project.id}>{project.code} — {project.name}</option>)}
      </select></label>
      <label>Sites <select multiple value={value.siteIds} disabled={disabled || !sites.isSuccess || !availableSites.length}
        onChange={event => update({ ...value, siteIds: selectedIds(event) })}>
        {availableSites.map(site => <option key={site.id} value={site.id}>{site.code} — {site.name}</option>)}
      </select></label>
      {(projects.error || sites.error) && <p role="alert">Unable to load scope options.</p>}
    </>
  );
}
