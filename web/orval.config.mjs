export default {
  portal: {
    input: '../contracts/openapi/v1.yaml',
    output: {
      schemas: './src/services/api/generated',
      clean: true,
      indexFiles: false,
    },
  },
}
