import { DynamoDBClient, ListTablesCommand } from "@aws-sdk/client-dynamodb";
import dotenv from "dotenv";

dotenv.config();

async function checkTables() {
    console.log("Checking DynamoDB tables in different regions...");
    
    const regions = ['us-east-1', 'ap-south-1'];
    
    for (const region of regions) {
        try {
            console.log(`\nChecking region: ${region}`);
            const client = new DynamoDBClient({
                region: region,
                credentials: {
                    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
                }
            });
            
            const command = new ListTablesCommand({});
            const response = await client.send(command);
            
            const ourTables = response.TableNames.filter(name => 
                name === 'SecureStorage-Users' || name === 'SecureStorage-Files'
            );
            
            if (ourTables.length > 0) {
                console.log(`✅ Found tables in ${region}:`, ourTables);
            } else {
                console.log(`❌ No tables found in ${region}`);
            }
        } catch (error) {
            console.log(`❌ Error checking ${region}:`, error.message);
        }
    }
}

checkTables();