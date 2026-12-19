const buildUploadHourBreakdownSql = (uploadDateClause = "TRUE") => `
  SELECT
    EXTRACT(HOUR FROM i.created_at AT TIME ZONE 'Asia/Kolkata')::int AS hour,
    COUNT(*)::int AS value
  FROM images i
  JOIN users contributor ON contributor.id = i.uploaded_by
  WHERE contributor.role ILIKE 'contributor'
    AND ${uploadDateClause}
  GROUP BY EXTRACT(HOUR FROM i.created_at AT TIME ZONE 'Asia/Kolkata')
  ORDER BY value DESC, hour ASC
`;

module.exports = { buildUploadHourBreakdownSql };
