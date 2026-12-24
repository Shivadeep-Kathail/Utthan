const RANGE_OPERATORS = ['gte', 'gt', 'lte', 'lt'];
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
const MAX_PAGE = 100000;

const isText = (value) => typeof value === 'string' && value !== '';

/** Read a whole number from a query parameter, or use the fallback. */
const readInteger = (value, fallback, max) => {
  const number = isText(value) ? Math.floor(Number(value)) : NaN;
  return number >= 1 ? Math.min(number, max) : fallback;
};

/**
 * Filtering, sorting, field selection and paging for list endpoints.
 *
 * Query parameters come from the client, so nothing in them reaches the
 * database unless the endpoint lists it. Anything else is ignored:
 *
 *   filter  exact matches, e.g. ?type=fundraising
 *   convert for a filter that means more than an exact match: a function that
 *           turns its value into database conditions, e.g. { type: whereType }
 *   range   comparisons, e.g. ?amountNeeded[gte]=5000
 *   sort    e.g. ?sort=-createdAt,title
 *   fields  e.g. ?fields=title,slug. All listed fields are returned by default
 *
 * Client filters are added to the endpoint's own conditions with $and. They
 * can narrow a list, but can never replace a rule such as "active only".
 */
class ApiFeatures {
  constructor(query, queryString, allowed = {}) {
    this.query = query;
    this.queryString = queryString;
    this.allowed = {
      filter: [],
      convert: {},
      range: [],
      sort: [],
      fields: [],
      ...allowed,
    };
  }

  filter() {
    const conditions = [];

    this.allowed.filter.forEach((field) => {
      const value = this.queryString[field];
      if (!isText(value)) return;
      const convert = this.allowed.convert[field];
      conditions.push(convert ? convert(value) : { [field]: value });
    });

    this.allowed.range.forEach((field) => {
      const value = this.queryString[field];
      if (isText(value)) conditions.push({ [field]: value });
      if (!value || typeof value !== 'object') return;

      RANGE_OPERATORS.forEach((operator) => {
        if (isText(value[operator])) {
          conditions.push({ [field]: { [`$${operator}`]: value[operator] } });
        }
      });
    });

    if (conditions.length > 0) this.query = this.query.and(conditions);
    return this;
  }

  sort() {
    const requested = isText(this.queryString.sort)
      ? this.queryString.sort.split(',')
      : [];
    const sortBy = requested.filter((field) =>
      this.allowed.sort.includes(field.replace(/^-/, '')),
    );
    if (sortBy.length === 0) sortBy.push('-createdAt');

    // _id breaks ties, so a row can't repeat or go missing between pages.
    this.query = this.query.sort([...sortBy, '-_id'].join(' '));
    return this;
  }

  limitFields() {
    const requested = isText(this.queryString.fields)
      ? this.queryString.fields.split(',')
      : [];
    const fields = requested.filter((field) =>
      this.allowed.fields.includes(field),
    );
    const selected = fields.length > 0 ? fields : this.allowed.fields;
    this.query = this.query.select(selected.join(' '));
    return this;
  }

  paginate() {
    this.page = readInteger(this.queryString.page, 1, MAX_PAGE);
    this.limit = readInteger(this.queryString.limit, DEFAULT_LIMIT, MAX_LIMIT);
    this.query = this.query
      .skip((this.page - 1) * this.limit)
      .limit(this.limit);
    return this;
  }

  /** Run the query. Returns the rows and the numbers needed for paging. */
  async run() {
    this.filter().sort().limitFields().paginate();

    const [rows, total] = await Promise.all([
      this.query,
      this.query.model.countDocuments(this.query.getFilter()),
    ]);

    return {
      rows,
      paging: {
        results: rows.length,
        total,
        page: this.page,
        totalPages: Math.ceil(total / this.limit),
      },
    };
  }
}

module.exports = ApiFeatures;
