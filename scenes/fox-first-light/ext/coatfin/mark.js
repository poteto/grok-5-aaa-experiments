export const GN = [18, 14, 6],
  GC = 0.017,
  G0 = [0.13, 0.18, 0.004],
  GR = 0.08;
export const GROWS = 126;
const B64 =
  'j56rus/j+f//////////////hJOgssPY7v//////////////kI2co7fP5Pv/////////////p56borfL4fn/////////////vrWssLzN4vr/////////////1srDvsTT5/7/////////+PT0Fd3RzNLf7Pf/////+e7o3tnaD+ff2dbW2+Xw+/Lu4dbOxb6/Exjf1cvJ0Nbh6+HZzL+1r6SlEhMd0sjExMzZ3NHHuqqfmouOCw4ZKjbBwcvNwsK8sKCVbXlvAAIRIi03NzJHV1dJUGJjYGRaAAAFFB8nJz1Va2xVRVNTS0pCAAAAAw0TJD5XlpVVOzw8Mi8pcpegscba8v//////////////fIWOorfP5fz/////////////eYKFmK3C2vP/////////////YJWJkqW81vD/////////////SKqdnai+1/H/////////////MUKuprDE2/T/////////+PT1Jsm+ucDP2+j0/vn39uvm3tnaKDHFvr3BydXg7OLf3NLLxb6/LS86vbOxusHQ2s3Jw7qwraOlLC40Q66rrLXGzb61rKKWlYmQJCcwPk5Yp7PFwbKlm42CfnxtFhgkNENNTUNMWVtaZnRyZ2VaAwUSIzE4OEBab3RdWlxbT0pCAAAAEBsgKkNbjo5dQ0FBNy8qYGhdtcTZ8f//////////////bnWSn7XM4vn/////////////b3d9k6a91vD/////////////X2p8hJ240+7/////////////SFtwhZ240+7/////////////OVFkk6O71e/8////////+/f6OEqnoq2/zdvm8e/u8uzn4t3gQEmrpKWsusbS3NfU2dPNysTISEpSpZ2cqrS9ysC6wLuzsq2zRUlHWZeRlaKvvaujqKKbm5ylOj5CUWJvb5+ttqGRjYeLbmhaKSszP1FbXVRNWWJze3duYlxOExUfLDtCRkZfcHFgY15aTEU8AAAIFyMqLUhjendeSEZANiwlTVhVRMzg8///////////////WGtmqbnN4vr/////////////WGxylKi+1/H/////////////UGV7ip+50+7/////////////Q1tzhJ240+7/////////////R1xzg5240+z1/f7/////////SV6UkaK1yNLe5ufn7PPu7ensVV1tipGisrrKzc7M1NvW1tPXYWVnc4WRmqaztrWyvcHAwcHGXGNZbXyDjpCepqCap6musLS9TFFMYGt5fo+WpJOCkZahVE5DNjo7SFRfZV5dWW19emxcTkc9HiAlLj1GSklYY2NjY11PQDYuBAYMGCQsMkNbaGdXSEU5LiEaPkdEONXl+f//////////////R1JQS8HV6f//////////////R1RgW7bI3vf/////////////QVpsaaq/2PL/////////////QVhzd6G61O//////////////Tmd5gp240+r08vT7////////UGuAiqKyxNHd2dri6/f7+/n8Xmp5hY+esbjFwMPL0uHm5+fqcHxseYSMlqOqq6+wu87T1dfdbHVkbnyHhY6Qk5aWqbrCyc7WVlpSYWp5gH6DjomInay4OjMsPT87SVRfZWtwbXl+Y1hJOS8nIiQlLz1GUGBhY2NjWE8/LyIcCAkNGSQuQU1NUE5IQjwvIBILKTAuJh7w////////////////MDg6OC7i9f//////////////MEJLSD3V6v//////////////NEpaW07I4Pn/////////////QFJjZKzC2vP/////////////TmZwlaO71e3z7u/3////////UGp4h524ydXa09Xd6Pf/////XmZ5hZWmuL7AuLvE0uH0+/z/cHxqdHGXo6qnnqOsu87l7PD1a3RjZWudlpGPiYmWqcHY4+nuVlpSV19kcH6EhYKIo77PIxkTPT86Q0xVYXt8fX51o7syIxYPIiQhKjhAV21vdW9hUz4tHQ0GCAkKFSAyR1RVW1lKPi8hEQEA';
export function markRows() {
  const s = atob(B64),
    o = new Float32Array(GROWS * 4);
  for (let i = 0; i < o.length; i++)
    o[i] = s.charCodeAt(3 * i) + 256 * s.charCodeAt(3 * i + 1) + 65536 * s.charCodeAt(3 * i + 2);
  return o;
}
