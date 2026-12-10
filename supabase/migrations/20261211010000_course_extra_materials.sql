-- The course spec gains extraMaterials: the PDFs a student reads beside the modules, edited by
-- the lecturer and published with the course. The two files that ship with the web app are added
-- to the published spec and to any draft, so publishing a draft does not drop them.
with files as (
  select '[
    { "title": "How to install Python", "url": "/extra-materials/how-to-install-python.pdf" },
    { "title": "History of Python", "url": "/extra-materials/history-of-python.pdf" }
  ]'::jsonb as list
)
update public.courses
set spec = case when spec ? 'extraMaterials' then spec else jsonb_set(spec, '{extraMaterials}', files.list) end,
    draft = case
      when draft is null or draft ? 'extraMaterials' then draft
      else jsonb_set(draft, '{extraMaterials}', files.list)
    end
from files
where id = 'intro_python';
